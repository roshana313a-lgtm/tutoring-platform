<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Bell,
  BellRing,
  CircleDollarSign,
  CreditCard,
  Download,
  FileClock,
  GraduationCap,
  LoaderCircle,
  Mail,
  Plus,
  Save,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Tags,
  Trash2,
  X,
} from 'lucide-vue-next'

import {
  createTaxonomyItem,
  deleteTaxonomyItem,
  downloadAdminCsv,
  fetchAdminTaxonomy,
  fetchAuditLogs,
  fetchNotificationTemplates,
  fetchPaymentConfig,
  fetchPoliciesConfig,
  fetchSmtpConfig,
  saveNotificationTemplate,
  savePaymentConfig,
  savePoliciesConfig,
  saveSmtpConfig,
  testSmtpConfig,
  updateTaxonomyItem,
  type AuditEventRecord,
  type MaskedPaymentConfig,
  type MaskedSmtpConfig,
  type NotificationTemplate,
  type PolicyRetentionSettings,
  type TaxonomyItem,
  type TaxonomyKind,
} from '../api/governance'
import { fetchSettings, saveSettings, type PlatformSettings } from '../api/settings'

const { t, locale } = useI18n()

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const CLASS_DURATION_MIN = 1
const CLASS_DURATION_MAX = 1440
const CANCELLATION_HOURS_MIN = 0
const CANCELLATION_HOURS_MAX = 720
const COMMISSION_MIN = 0
const COMMISSION_MAX = 100
const TOAST_DURATION_MS = 5000

type WorkspaceKey = 'base' | 'taxonomy' | 'integrations' | 'templates' | 'policies' | 'audit'
type TabKey = 'academic' | 'financial' | 'system'
type ToastType = 'success' | 'error'

const workspaces: { key: WorkspaceKey; labelKey: string; icon: unknown }[] = [
  { key: 'base', labelKey: 'admin.settings.workspaces.base', icon: Settings2 },
  { key: 'taxonomy', labelKey: 'admin.settings.workspaces.taxonomy', icon: Tags },
  { key: 'integrations', labelKey: 'admin.settings.workspaces.integrations', icon: CreditCard },
  { key: 'templates', labelKey: 'admin.settings.workspaces.templates', icon: Bell },
  { key: 'policies', labelKey: 'admin.settings.workspaces.policies', icon: ShieldCheck },
  { key: 'audit', labelKey: 'admin.settings.workspaces.audit', icon: FileClock },
]

const tabs: { key: TabKey; labelKey: string; icon: unknown }[] = [
  { key: 'academic', labelKey: 'admin.settings.tabs.academic', icon: GraduationCap },
  { key: 'financial', labelKey: 'admin.settings.tabs.financial', icon: CircleDollarSign },
  { key: 'system', labelKey: 'admin.settings.tabs.system', icon: Settings2 },
]

const activeWorkspace = ref<WorkspaceKey>('base')
const activeTab = ref<TabKey>('academic')

const form = reactive<PlatformSettings>({
  institute_name: '',
  support_email: '',
  default_class_duration: 60,
  min_cancellation_hours: 24,
  default_hourly_rate: 0,
  currency: 'تومان',
  commission_rate: 10,
  enable_email_notifications: true,
  maintenance_mode: false,
})

function asText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback
}

function asWholeNumber(value: unknown, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback
}

function asFlag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function applySettings(settings: Partial<PlatformSettings> | null | undefined): void {
  form.institute_name = asText(settings?.institute_name, '')
  form.support_email = asText(settings?.support_email, '')
  form.default_class_duration = asWholeNumber(settings?.default_class_duration, 60)
  form.min_cancellation_hours = asWholeNumber(settings?.min_cancellation_hours, 24)
  form.default_hourly_rate = asWholeNumber(settings?.default_hourly_rate, 0)
  form.currency = asText(settings?.currency, 'تومان')
  form.commission_rate = asWholeNumber(settings?.commission_rate, 10)
  form.enable_email_notifications = asFlag(settings?.enable_email_notifications, true)
  form.maintenance_mode = asFlag(settings?.maintenance_mode, false)
}

const errors = reactive<Record<string, string>>({})
const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
const toast = ref<{ type: ToastType; message: string } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null

const workspaceLoading = ref(false)

// Taxonomy state
const taxonomyItems = ref<TaxonomyItem[]>([])
const newTaxForm = reactive<{
  kind: TaxonomyKind
  code: string
  label_fa: string
  label_en: string
}>({ kind: 'language', code: '', label_fa: '', label_en: '' })

// SMTP & Payment state (masked secrets)
const smtpConfig = ref<MaskedSmtpConfig | null>(null)
const smtpForm = reactive({
  host: '',
  port: 587,
  username: '',
  password: '',
  sender_name: '',
  sender_email: '',
  use_tls: true,
})
const testEmailRecipient = ref('')

const paymentConfig = ref<MaskedPaymentConfig | null>(null)
const paymentForm = reactive({
  provider: 'zarinpal' as 'zarinpal' | 'idpay' | 'stripe' | 'manual',
  merchant_id: '',
  secret_key: '',
  webhook_secret: '',
  currency: 'تومان',
  enabled_methods: ['online_gateway', 'wallet_credit'],
  sandbox_mode: true,
})

// Policies & Notification templates
const policiesForm = reactive<PolicyRetentionSettings>({
  late_submission_policy: 'allow_marked_late',
  refund_policy: 'full_within_window',
  booking_horizon_days: 30,
  retention_accounts_days: 730,
  retention_audit_days: 1095,
  retention_recordings_days: 180,
})
const templates = ref<NotificationTemplate[]>([])

// Audit logs
const auditLogs = ref<AuditEventRecord[]>([])
const auditFilters = reactive({
  actor: '',
  action: '',
  entity_type: '',
  from: '',
  to: '',
})

const currencyLabel = computed(() => form.currency.trim())

function clearToast(): void {
  toast.value = null
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
}

function notify(type: ToastType, message: string): void {
  clearToast()
  toast.value = { type, message }
  toastTimer = setTimeout(clearToast, TOAST_DURATION_MS)
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max
}

function validate(): boolean {
  for (const key of Object.keys(errors)) delete errors[key]

  if (!form.institute_name.trim()) {
    errors.institute_name = t('validation.instituteName')
  }
  if (!EMAIL_PATTERN.test(form.support_email.trim())) {
    errors.support_email = t('validation.supportEmail')
  }
  if (!inRange(Number(form.default_class_duration), CLASS_DURATION_MIN, CLASS_DURATION_MAX)) {
    errors.default_class_duration = t('validation.classDuration')
  }
  if (!inRange(Number(form.min_cancellation_hours), CANCELLATION_HOURS_MIN, CANCELLATION_HOURS_MAX)) {
    errors.min_cancellation_hours = t('validation.cancellationHours')
  }
  if (!Number.isFinite(Number(form.default_hourly_rate)) || Number(form.default_hourly_rate) < 0) {
    errors.default_hourly_rate = t('validation.defaultRate')
  }
  if (!form.currency.trim() || form.currency.trim().length > 16) {
    errors.currency = t('validation.currencyRequired')
  }
  if (!inRange(Number(form.commission_rate), COMMISSION_MIN, COMMISSION_MAX)) {
    errors.commission_rate = t('validation.commissionRate')
  }

  if (Object.keys(errors).length > 0) {
    activeTab.value = tabForFirstError()
    return false
  }

  return true
}

function tabForFirstError(): TabKey {
  if (errors.institute_name || errors.support_email) return 'academic'
  if (errors.default_class_duration || errors.min_cancellation_hours) return 'academic'
  if (errors.default_hourly_rate || errors.currency || errors.commission_rate) return 'financial'
  return 'system'
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = ''

  try {
    applySettings(await fetchSettings())
  } catch {
    loadError.value = t('errors.settingsLoad')
  } finally {
    loading.value = false
  }
}

async function submit(): Promise<void> {
  clearToast()

  if (!validate()) {
    notify('error', t('errors.formErrors'))
    return
  }

  saving.value = true
  try {
    const saved = await saveSettings({
      institute_name: form.institute_name.trim(),
      support_email: form.support_email.trim(),
      default_class_duration: Number(form.default_class_duration),
      min_cancellation_hours: Number(form.min_cancellation_hours),
      default_hourly_rate: Number(form.default_hourly_rate),
      currency: form.currency.trim(),
      commission_rate: Number(form.commission_rate),
      enable_email_notifications: form.enable_email_notifications,
      maintenance_mode: form.maintenance_mode,
    })
    applySettings(saved)
    notify('success', t('admin.settings.saved'))
  } catch {
    notify('error', t('errors.settingsSave'))
  } finally {
    saving.value = false
  }
}

async function switchWorkspace(ws: WorkspaceKey): Promise<void> {
  activeWorkspace.value = ws
  if (ws === 'base') return
  workspaceLoading.value = true
  try {
    if (ws === 'taxonomy') {
      taxonomyItems.value = await fetchAdminTaxonomy()
    } else if (ws === 'integrations') {
      const [smtp, pay] = await Promise.all([fetchSmtpConfig(), fetchPaymentConfig()])
      smtpConfig.value = smtp
      smtpForm.host = smtp.host
      smtpForm.port = smtp.port
      smtpForm.username = smtp.username
      smtpForm.password = ''
      smtpForm.sender_name = smtp.sender_name
      smtpForm.sender_email = smtp.sender_email
      smtpForm.use_tls = smtp.use_tls

      paymentConfig.value = pay
      paymentForm.provider = pay.provider
      paymentForm.merchant_id = pay.merchant_id
      paymentForm.secret_key = ''
      paymentForm.webhook_secret = ''
      paymentForm.currency = pay.currency
      paymentForm.enabled_methods = [...pay.enabled_methods]
      paymentForm.sandbox_mode = pay.sandbox_mode
    } else if (ws === 'templates') {
      templates.value = await fetchNotificationTemplates()
    } else if (ws === 'policies') {
      Object.assign(policiesForm, await fetchPoliciesConfig())
    } else if (ws === 'audit') {
      auditLogs.value = await fetchAuditLogs(auditFilters)
    }
  } catch {
    notify('error', t('admin.settings.messages.loadWorkspaceError'))
  } finally {
    workspaceLoading.value = false
  }
}

async function addTaxonomy(): Promise<void> {
  if (!newTaxForm.code.trim() || !newTaxForm.label_fa.trim() || !newTaxForm.label_en.trim()) {
    return
  }
  try {
    const created = await createTaxonomyItem({
      kind: newTaxForm.kind,
      code: newTaxForm.code.trim(),
      label_fa: newTaxForm.label_fa.trim(),
      label_en: newTaxForm.label_en.trim(),
    })
    taxonomyItems.value.push(created)
    newTaxForm.code = ''
    newTaxForm.label_fa = ''
    newTaxForm.label_en = ''
    notify('success', t('admin.settings.messages.taxAdded'))
  } catch {
    notify('error', t('admin.settings.messages.taxAddError'))
  }
}

async function toggleTaxonomyActive(item: TaxonomyItem): Promise<void> {
  try {
    const updated = await updateTaxonomyItem(item.id, { active: !item.active })
    taxonomyItems.value = taxonomyItems.value.map((i) => (i.id === updated.id ? updated : i))
    notify('success', t('admin.settings.messages.taxUpdated'))
  } catch {
    notify('error', t('admin.settings.messages.taxUpdateError'))
  }
}

async function removeTaxonomy(item: TaxonomyItem): Promise<void> {
  try {
    await deleteTaxonomyItem(item.id)
    taxonomyItems.value = taxonomyItems.value.filter((i) => i.id !== item.id)
    notify('success', t('admin.settings.messages.taxDeleted'))
  } catch {
    notify('error', t('admin.settings.messages.taxDeleteError'))
  }
}

async function submitSmtp(): Promise<void> {
  try {
    const saved = await saveSmtpConfig({
      host: smtpForm.host.trim(),
      port: Number(smtpForm.port),
      username: smtpForm.username.trim(),
      password: smtpForm.password.trim() || undefined,
      sender_name: smtpForm.sender_name.trim(),
      sender_email: smtpForm.sender_email.trim(),
      use_tls: smtpForm.use_tls,
    })
    smtpConfig.value = saved
    smtpForm.password = ''
    notify('success', t('admin.settings.messages.smtpSaved'))
  } catch {
    notify('error', t('admin.settings.messages.smtpSaveError'))
  }
}

async function sendTestSmtp(): Promise<void> {
  if (!EMAIL_PATTERN.test(testEmailRecipient.value.trim())) {
    notify('error', t('admin.settings.messages.smtpInvalidEmail'))
    return
  }
  try {
    smtpConfig.value = await testSmtpConfig(testEmailRecipient.value.trim())
    notify('success', smtpConfig.value.last_test_status || t('admin.settings.messages.smtpTestDone'))
  } catch {
    notify('error', t('admin.settings.messages.smtpTestError'))
  }
}

async function submitPayment(): Promise<void> {
  try {
    const saved = await savePaymentConfig({
      provider: paymentForm.provider,
      merchant_id: paymentForm.merchant_id.trim(),
      secret_key: paymentForm.secret_key.trim() || undefined,
      webhook_secret: paymentForm.webhook_secret.trim() || undefined,
      currency: paymentForm.currency.trim(),
      enabled_methods: paymentForm.enabled_methods,
      sandbox_mode: paymentForm.sandbox_mode,
    })
    paymentConfig.value = saved
    paymentForm.secret_key = ''
    paymentForm.webhook_secret = ''
    notify('success', t('admin.settings.messages.paymentSaved'))
  } catch {
    notify('error', t('admin.settings.messages.paymentSaveError'))
  }
}

async function submitTemplate(tpl: NotificationTemplate): Promise<void> {
  try {
    await saveNotificationTemplate(tpl.key, {
      channel_email: tpl.channel_email,
      channel_in_app: tpl.channel_in_app,
      subject_fa: tpl.subject_fa,
      body_fa: tpl.body_fa,
    })
    const title = locale.value === 'en' ? (tpl.title_en || tpl.title_fa) : tpl.title_fa
    notify('success', t('admin.settings.messages.templateSaved', { title }))
  } catch {
    notify('error', t('admin.settings.messages.templateSaveError'))
  }
}

async function submitPolicies(): Promise<void> {
  try {
    Object.assign(policiesForm, await savePoliciesConfig({ ...policiesForm }))
    notify('success', t('admin.settings.messages.policiesSaved'))
  } catch {
    notify('error', t('admin.settings.messages.policiesSaveError'))
  }
}

async function filterAuditLogs(): Promise<void> {
  workspaceLoading.value = true
  try {
    auditLogs.value = await fetchAuditLogs(auditFilters)
  } catch {
    notify('error', t('admin.settings.messages.auditLoadError'))
  } finally {
    workspaceLoading.value = false
  }
}

async function exportAudit(): Promise<void> {
  try {
    await downloadAdminCsv('audit')
    notify('success', t('admin.settings.messages.auditExported'))
  } catch {
    notify('error', t('admin.settings.messages.auditExportError'))
  }
}

onMounted(load)
</script>

<template>
  <section class="settings-page" data-test="settings-page">
    <header class="page-header">
      <div>
        <p class="eyebrow">{{ t('admin.settings.eyebrow') }}</p>
        <h2>{{ t('admin.settings.title') }}</h2>
        <p class="subtitle">{{ t('admin.settings.subtitle') }}</p>
      </div>
      <span class="header-icon" aria-hidden="true">
        <Settings2 :size="20" />
      </span>
    </header>

    <nav class="workspace-nav" :aria-label="t('admin.settings.workspaceNavAria')">
      <button
        v-for="ws in workspaces"
        :key="ws.key"
        type="button"
        class="ws-btn"
        :class="{ 'ws-active': activeWorkspace === ws.key }"
        :data-test="`settings-workspace-${ws.key}`"
        @click="switchWorkspace(ws.key)"
      >
        <component :is="ws.icon" :size="15" />
        {{ t(ws.labelKey) }}
      </button>
    </nav>

    <template v-if="activeWorkspace === 'base'">
      <p v-if="loading" class="panel state" data-test="settings-loading">
        <LoaderCircle :size="16" class="spin" />
        {{ t('common.loading') }}
      </p>

      <p v-else-if="loadError" class="panel state state-error" role="alert" data-test="settings-load-error">
        {{ loadError }}
      </p>

      <form v-else class="panel" data-test="settings-form" @submit.prevent="submit">
        <div class="tabs" role="tablist" :aria-label="t('admin.settings.tabsAria')">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            type="button"
            role="tab"
            class="tab"
            :class="{ 'tab-active': activeTab === tab.key }"
            :aria-selected="activeTab === tab.key ? 'true' : 'false'"
            :data-test="`settings-tab-${tab.key}`"
            @click="activeTab = tab.key"
          >
            <component :is="tab.icon" :size="16" />
            {{ t(tab.labelKey) }}
          </button>
        </div>

        <div v-if="activeTab === 'academic'" class="tab-panel" data-test="settings-panel-academic">
          <label class="field">
            <span class="field-label">{{ t('admin.settings.instituteName') }}</span>
            <input v-model="form.institute_name" data-test="institute-name" type="text" />
            <span v-if="errors.institute_name" class="field-error" data-test="institute-name-error">
              {{ errors.institute_name }}
            </span>
          </label>

          <label class="field">
            <span class="field-label">{{ t('admin.settings.supportEmail') }}</span>
            <input v-model="form.support_email" data-test="support-email" type="email" dir="ltr" />
            <span v-if="errors.support_email" class="field-error" data-test="support-email-error">
              {{ errors.support_email }}
            </span>
          </label>

          <div class="field-row">
            <label class="field">
              <span class="field-label">{{ t('admin.settings.classDuration') }}</span>
              <input
                v-model.number="form.default_class_duration"
                data-test="class-duration"
                type="number"
                min="1"
                max="1440"
                step="5"
              />
              <span class="field-hint">{{ t('admin.settings.classDurationHint') }}</span>
              <span
                v-if="errors.default_class_duration"
                class="field-error"
                data-test="class-duration-error"
              >
                {{ errors.default_class_duration }}
              </span>
            </label>

            <label class="field">
              <span class="field-label">{{ t('admin.settings.cancellationHours') }}</span>
              <input
                v-model.number="form.min_cancellation_hours"
                data-test="cancellation-hours"
                type="number"
                min="0"
                max="720"
                step="1"
              />
              <span class="field-hint">{{ t('admin.settings.cancellationHoursHint') }}</span>
              <span
                v-if="errors.min_cancellation_hours"
                class="field-error"
                data-test="cancellation-hours-error"
              >
                {{ errors.min_cancellation_hours }}
              </span>
            </label>
          </div>
        </div>

        <div v-else-if="activeTab === 'financial'" class="tab-panel" data-test="settings-panel-financial">
          <label class="field">
            <span class="field-label">{{ t('admin.settings.defaultRate') }}</span>
            <input
              v-model.number="form.default_hourly_rate"
              data-test="default-rate"
              type="number"
              min="0"
              step="1000"
            />
            <span class="field-hint">{{ currencyLabel }}</span>
            <span
              v-if="errors.default_hourly_rate"
              class="field-error"
              data-test="default-rate-error"
            >
              {{ errors.default_hourly_rate }}
            </span>
          </label>

          <label class="field">
            <span class="field-label">{{ t('admin.settings.currency') }}</span>
            <input
              v-model="form.currency"
              data-test="currency"
              type="text"
              :placeholder="t('admin.settings.currencyPlaceholder')"
            />
            <span v-if="errors.currency" class="field-error" data-test="currency-error">
              {{ errors.currency }}
            </span>
          </label>

          <label class="field">
            <span class="field-label">{{ t('admin.settings.commissionRate') }}</span>
            <input
              v-model.number="form.commission_rate"
              data-test="commission-rate"
              type="number"
              min="0"
              max="100"
              step="1"
            />
            <span class="field-hint">{{ t('admin.settings.commissionRateHint') }}</span>
            <span
              v-if="errors.commission_rate"
              class="field-error"
              data-test="commission-rate-error"
            >
              {{ errors.commission_rate }}
            </span>
          </label>
        </div>

        <div v-else class="tab-panel" data-test="settings-panel-system">
          <label class="switch-row">
            <span class="switch-copy">
              <span class="switch-title">
                <BellRing :size="16" />
                {{ t('admin.settings.emailNotifications') }}
              </span>
              <span class="field-hint">{{ t('admin.settings.emailNotificationsHint') }}</span>
            </span>
            <input
              v-model="form.enable_email_notifications"
              data-test="email-notifications-toggle"
              type="checkbox"
              class="switch-input"
            />
            <span class="switch-track" aria-hidden="true" />
          </label>

          <label class="switch-row">
            <span class="switch-copy">
              <span class="switch-title">
                <ShieldAlert :size="16" />
                {{ t('admin.settings.maintenanceMode') }}
              </span>
              <span class="field-hint">{{ t('admin.settings.maintenanceModeHint') }}</span>
            </span>
            <input
              v-model="form.maintenance_mode"
              data-test="maintenance-toggle"
              type="checkbox"
              class="switch-input"
            />
            <span class="switch-track" aria-hidden="true" />
          </label>

          <p v-if="form.maintenance_mode" class="maintenance-warning" data-test="maintenance-warning">
            <ShieldAlert :size="16" />
            {{ t('admin.settings.maintenanceWarning') }}
          </p>
        </div>

        <p class="security-note" data-test="settings-security-note">
          <ShieldCheck :size="16" />
          {{ t('admin.settings.securityNote') }}
        </p>

        <div class="form-actions">
          <button type="submit" class="save-button" data-test="settings-submit" :disabled="saving">
            <Save :size="16" />
            {{ saving ? t('common.saving') : t('admin.settings.submit') }}
          </button>
        </div>
      </form>
    </template>

    <!-- Workspace: Taxonomy CRUD -->
    <div v-else-if="activeWorkspace === 'taxonomy'" class="panel" data-test="taxonomy-panel">
      <h3>{{ t('admin.settings.taxonomyPanel.title') }}</h3>
      <form class="inline-grid" @submit.prevent="addTaxonomy">
        <select v-model="newTaxForm.kind" data-test="taxonomy-kind">
          <option value="language">{{ t('admin.settings.taxonomyPanel.kindLanguage') }}</option>
          <option value="level">{{ t('admin.settings.taxonomyPanel.kindLevel') }}</option>
          <option value="subject">{{ t('admin.settings.taxonomyPanel.kindSubject') }}</option>
        </select>
        <input
          v-model="newTaxForm.code"
          required
          :placeholder="t('admin.settings.taxonomyPanel.codePlaceholder')"
          dir="ltr"
          data-test="taxonomy-code"
        />
        <input
          v-model="newTaxForm.label_fa"
          required
          :placeholder="t('admin.settings.taxonomyPanel.labelFaPlaceholder')"
          data-test="taxonomy-label-fa"
        />
        <input
          v-model="newTaxForm.label_en"
          required
          :placeholder="t('admin.settings.taxonomyPanel.labelEnPlaceholder')"
          dir="ltr"
          data-test="taxonomy-label-en"
        />
        <button type="submit" class="save-button" data-test="taxonomy-add-btn">
          <Plus :size="15" />
          {{ t('admin.settings.taxonomyPanel.addBtn') }}
        </button>
      </form>

      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>{{ t('admin.settings.taxonomyPanel.colKind') }}</th>
              <th>{{ t('admin.settings.taxonomyPanel.colCode') }}</th>
              <th>{{ t('admin.settings.taxonomyPanel.colLabelFa') }}</th>
              <th>{{ t('admin.settings.taxonomyPanel.colLabelEn') }}</th>
              <th>{{ t('admin.settings.taxonomyPanel.colStatus') }}</th>
              <th>{{ t('admin.settings.taxonomyPanel.colAction') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in taxonomyItems" :key="item.id" data-test="taxonomy-row">
              <td>
                {{
                  item.kind === 'language'
                    ? t('admin.settings.taxonomyPanel.kindLanguage')
                    : item.kind === 'level'
                      ? t('admin.settings.taxonomyPanel.kindLevel')
                      : t('admin.settings.taxonomyPanel.kindSubject')
                }}
              </td>
              <td dir="ltr">{{ item.code }}</td>
              <td>{{ item.label_fa }}</td>
              <td dir="ltr">{{ item.label_en }}</td>
              <td>
                {{ item.active ? t('admin.settings.taxonomyPanel.active') : t('admin.settings.taxonomyPanel.inactive') }}
              </td>
              <td class="row-actions">
                <button type="button" class="mini-btn" @click="toggleTaxonomyActive(item)">
                  {{
                    item.active
                      ? t('admin.settings.taxonomyPanel.deactivate')
                      : t('admin.settings.taxonomyPanel.activate')
                  }}
                </button>
                <button type="button" class="mini-btn danger" data-test="taxonomy-delete" @click="removeTaxonomy(item)">
                  <Trash2 :size="13" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Workspace: Masked Integrations (SMTP & Payment) -->
    <div v-else-if="activeWorkspace === 'integrations'" class="panel" data-test="integrations-panel">
      <h3>{{ t('admin.settings.integrationsPanel.smtpTitle') }}</h3>
      <form class="field-stack" @submit.prevent="submitSmtp">
        <div class="field-row">
          <label class="field">
            <span class="field-label">{{ t('admin.settings.integrationsPanel.smtpHost') }}</span>
            <input v-model="smtpForm.host" required dir="ltr" data-test="smtp-host" />
          </label>
          <label class="field">
            <span class="field-label">{{ t('admin.settings.integrationsPanel.smtpPort') }}</span>
            <input v-model.number="smtpForm.port" required type="number" dir="ltr" data-test="smtp-port" />
          </label>
        </div>
        <div class="field-row">
          <label class="field">
            <span class="field-label">{{ t('admin.settings.integrationsPanel.smtpUser') }}</span>
            <input v-model="smtpForm.username" dir="ltr" data-test="smtp-username" />
          </label>
          <label class="field">
            <span class="field-label">
              {{ t('admin.settings.integrationsPanel.smtpNewPass') }}
              <span v-if="smtpConfig?.has_password" class="masked-hint">
                {{ t('admin.settings.integrationsPanel.currentMasked', { masked: smtpConfig.password_masked }) }}
              </span>
            </span>
            <input
              v-model="smtpForm.password"
              type="password"
              dir="ltr"
              :placeholder="t('admin.settings.integrationsPanel.smtpPassPlaceholder')"
              data-test="smtp-password"
            />
          </label>
        </div>
        <div class="field-row">
          <label class="field">
            <span class="field-label">{{ t('admin.settings.integrationsPanel.senderName') }}</span>
            <input v-model="smtpForm.sender_name" required data-test="smtp-sender-name" />
          </label>
          <label class="field">
            <span class="field-label">{{ t('admin.settings.integrationsPanel.senderEmail') }}</span>
            <input v-model="smtpForm.sender_email" required type="email" dir="ltr" data-test="smtp-sender-email" />
          </label>
        </div>
        <div class="row-actions">
          <button type="submit" class="save-button" data-test="smtp-save">
            {{ t('admin.settings.integrationsPanel.saveSmtp') }}
          </button>
          <input
            v-model="testEmailRecipient"
            type="email"
            dir="ltr"
            placeholder="test@example.com"
            class="inline-input"
            data-test="smtp-test-email"
          />
          <button type="button" class="mini-btn" data-test="smtp-test-btn" @click="sendTestSmtp">
            <Mail :size="14" />
            {{ t('admin.settings.integrationsPanel.sendTestEmail') }}
          </button>
        </div>
        <p v-if="smtpConfig?.last_test_status" class="field-hint" data-test="smtp-test-result">
          {{ smtpConfig.last_test_status }}
        </p>
      </form>

      <hr class="sep" />

      <h3>{{ t('admin.settings.integrationsPanel.paymentTitle') }}</h3>
      <form class="field-stack" @submit.prevent="submitPayment">
        <div class="field-row">
          <label class="field">
            <span class="field-label">{{ t('admin.settings.integrationsPanel.activeProvider') }}</span>
            <select v-model="paymentForm.provider" data-test="payment-provider">
              <option value="zarinpal">{{ t('admin.settings.integrationsPanel.providerZarinpal') }}</option>
              <option value="idpay">{{ t('admin.settings.integrationsPanel.providerIdpay') }}</option>
              <option value="stripe">{{ t('admin.settings.integrationsPanel.providerStripe') }}</option>
              <option value="manual">{{ t('admin.settings.integrationsPanel.providerManual') }}</option>
            </select>
          </label>
          <label class="field">
            <span class="field-label">{{ t('admin.settings.integrationsPanel.merchantId') }}</span>
            <input v-model="paymentForm.merchant_id" dir="ltr" data-test="payment-merchant" />
          </label>
        </div>
        <div class="field-row">
          <label class="field">
            <span class="field-label">
              {{ t('admin.settings.integrationsPanel.secretKey') }}
              <span v-if="paymentConfig?.has_secret_key" class="masked-hint">
                {{ t('admin.settings.integrationsPanel.currentMasked', { masked: paymentConfig.secret_key_masked }) }}
              </span>
            </span>
            <input
              v-model="paymentForm.secret_key"
              type="password"
              dir="ltr"
              :placeholder="t('admin.settings.integrationsPanel.secretPlaceholder')"
              data-test="payment-secret"
            />
          </label>
          <label class="field">
            <span class="field-label">{{ t('admin.settings.integrationsPanel.sandboxLabel') }}</span>
            <select v-model="paymentForm.sandbox_mode" data-test="payment-sandbox">
              <option :value="true">{{ t('admin.settings.integrationsPanel.sandboxOn') }}</option>
              <option :value="false">{{ t('admin.settings.integrationsPanel.sandboxOff') }}</option>
            </select>
          </label>
        </div>
        <button type="submit" class="save-button" data-test="payment-save">
          {{ t('admin.settings.integrationsPanel.savePayment') }}
        </button>
      </form>
    </div>

    <!-- Workspace: Notification Templates -->
    <div v-else-if="activeWorkspace === 'templates'" class="panel" data-test="templates-panel">
      <h3>{{ t('admin.settings.templatesPanel.title') }}</h3>
      <div v-for="tpl in templates" :key="tpl.key" class="tpl-card" data-test="template-card">
        <div class="tpl-head">
          <strong>{{ locale === 'en' ? (tpl.title_en || tpl.title_fa) : tpl.title_fa }}</strong>
          <div class="row-actions">
            <label class="checkbox-label">
              <input v-model="tpl.channel_email" type="checkbox" />
              {{ t('admin.settings.templatesPanel.channelEmail') }}
            </label>
            <label class="checkbox-label">
              <input v-model="tpl.channel_in_app" type="checkbox" />
              {{ t('admin.settings.templatesPanel.channelInApp') }}
            </label>
          </div>
        </div>
        <input
          v-model="tpl.subject_fa"
          type="text"
          :placeholder="t('admin.settings.templatesPanel.subjectPlaceholder')"
        />
        <textarea v-model="tpl.body_fa" rows="2" />
        <button type="button" class="mini-btn" @click="submitTemplate(tpl)">
          {{ t('admin.settings.templatesPanel.saveBtn') }}
        </button>
      </div>
    </div>

    <!-- Workspace: Policies & Retention -->
    <form v-else-if="activeWorkspace === 'policies'" class="panel" data-test="policies-panel" @submit.prevent="submitPolicies">
      <h3>{{ t('admin.settings.policiesPanel.title') }}</h3>
      <div class="field-row">
        <label class="field">
          <span class="field-label">{{ t('admin.settings.policiesPanel.latePolicy') }}</span>
          <select v-model="policiesForm.late_submission_policy">
            <option value="allow_marked_late">{{ t('admin.settings.policiesPanel.lateAllow') }}</option>
            <option value="block_after_deadline">{{ t('admin.settings.policiesPanel.lateBlock') }}</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">{{ t('admin.settings.policiesPanel.refundPolicy') }}</span>
          <select v-model="policiesForm.refund_policy">
            <option value="full_within_window">{{ t('admin.settings.policiesPanel.refundFull') }}</option>
            <option value="credit_only">{{ t('admin.settings.policiesPanel.refundCredit') }}</option>
            <option value="manual_review">{{ t('admin.settings.policiesPanel.refundManual') }}</option>
          </select>
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span class="field-label">{{ t('admin.settings.policiesPanel.bookingHorizonDays') }}</span>
          <input v-model.number="policiesForm.booking_horizon_days" type="number" min="1" max="365" />
        </label>
        <label class="field">
          <span class="field-label">{{ t('admin.settings.policiesPanel.retentionAuditDays') }}</span>
          <input v-model.number="policiesForm.retention_audit_days" type="number" min="30" max="3650" />
        </label>
        <label class="field">
          <span class="field-label">{{ t('admin.settings.policiesPanel.retentionRecordingsDays') }}</span>
          <input v-model.number="policiesForm.retention_recordings_days" type="number" min="7" max="3650" />
        </label>
      </div>
      <button type="submit" class="save-button" data-test="policies-save">
        {{ t('admin.settings.policiesPanel.saveBtn') }}
      </button>
    </form>

    <!-- Workspace: Audit Logs -->
    <div v-else-if="activeWorkspace === 'audit'" class="panel" data-test="audit-panel">
      <div class="subbar">
        <h3>{{ t('admin.settings.auditPanel.title') }}</h3>
        <button type="button" class="mini-btn" @click="exportAudit">
          <Download :size="14" />
          {{ t('admin.settings.auditPanel.exportCsv') }}
        </button>
      </div>
      <div class="inline-grid">
        <input
          v-model="auditFilters.actor"
          :placeholder="t('admin.settings.auditPanel.filterActor')"
          dir="ltr"
          data-test="audit-filter-actor"
        />
        <input
          v-model="auditFilters.action"
          :placeholder="t('admin.settings.auditPanel.filterAction')"
          dir="ltr"
          data-test="audit-filter-action"
        />
        <input
          v-model="auditFilters.entity_type"
          :placeholder="t('admin.settings.auditPanel.filterEntity')"
          dir="ltr"
          data-test="audit-filter-entity"
        />
        <button type="button" class="save-button" data-test="audit-filter-btn" @click="filterAuditLogs">
          {{ t('admin.settings.auditPanel.applyFilter') }}
        </button>
      </div>

      <p v-if="workspaceLoading" class="state">
        <LoaderCircle :size="16" class="spin" />
        {{ t('common.loading') }}
      </p>
      <p v-else-if="auditLogs.length === 0" class="field-hint">{{ t('admin.settings.auditPanel.empty') }}</p>
      <div v-else class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>{{ t('admin.settings.auditPanel.colTime') }}</th>
              <th>{{ t('admin.settings.auditPanel.colActor') }}</th>
              <th>{{ t('admin.settings.auditPanel.colAction') }}</th>
              <th>{{ t('admin.settings.auditPanel.colEntity') }}</th>
              <th>{{ t('admin.settings.auditPanel.colReason') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="ev in auditLogs" :key="ev.id" data-test="audit-row">
              <td dir="ltr">{{ ev.created_at.slice(0, 19).replace('T', ' ') }}</td>
              <td dir="ltr">{{ ev.actor_email }}</td>
              <td dir="ltr"><code>{{ ev.action }}</code></td>
              <td dir="ltr">{{ ev.entity_type }} ({{ ev.entity_id.slice(0, 8) }})</td>
              <td>{{ ev.reason || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <Transition name="toast">
      <div
        v-if="toast"
        class="toast"
        :class="`toast-${toast.type}`"
        :role="toast.type === 'error' ? 'alert' : 'status'"
        :data-test="toast.type === 'success' ? 'settings-success' : 'settings-error'"
      >
        <span>{{ toast.message }}</span>
        <button
          type="button"
          class="toast-close"
          data-test="settings-toast-close"
          :aria-label="t('common.close')"
          @click="clearToast"
        >
          <X :size="14" />
        </button>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.settings-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 24px 28px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.page-header h2 {
  margin: 0;
  color: var(--primary);
  font-size: var(--font-size-title);
}

.subtitle {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.header-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: var(--radius);
  background: var(--primary-light);
  color: var(--primary);
}

.workspace-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ws-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--card-bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.ws-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 24px 28px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.panel h3 {
  margin: 0;
  color: var(--primary);
}

.state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  padding: 32px 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.state-error {
  color: var(--error);
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 5px;
  border-radius: var(--radius);
  background: var(--bg);
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border: 0;
  border-radius: calc(var(--radius) - 2px);
  background: transparent;
  color: var(--text-muted);
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 600;
  cursor: pointer;
}

.tab-active {
  background: var(--card-bg);
  color: var(--primary);
  box-shadow: var(--shadow-sm, 0 1px 3px rgba(15, 23, 42, 0.12));
}

.tab-panel,
.field-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.field-row {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
}

.field {
  display: block;
  flex: 1 1 220px;
  max-width: 520px;
  text-align: start;
}

.field-label {
  display: block;
  margin-bottom: 8px;
  color: var(--text);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.masked-hint {
  color: var(--primary);
  font-size: var(--font-size-xs);
}

.field-hint {
  display: block;
  margin-top: 6px;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

input,
select,
textarea {
  width: 100%;
  padding: 11px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-sm);
}

textarea {
  resize: vertical;
  min-height: 76px;
  line-height: 1.7;
}

.field-error {
  display: block;
  margin-top: 6px;
  color: var(--error);
  font-size: var(--font-size-xs);
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  max-width: 720px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
}

.switch-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.switch-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-size: var(--font-size-sm);
  font-weight: 700;
}

.switch-input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.switch-track {
  position: relative;
  flex: 0 0 auto;
  width: 46px;
  height: 26px;
  border-radius: 999px;
  background: var(--border);
}

.switch-track::after {
  content: '';
  position: absolute;
  top: 3px;
  inset-inline-start: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.2s ease;
}

.switch-input:checked + .switch-track {
  background: var(--primary);
}

.switch-input:checked + .switch-track::after {
  transform: translateX(-20px);
}

:global(html[dir='ltr']) .switch-input:checked + .switch-track::after {
  transform: translateX(20px);
}

.maintenance-warning {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 720px;
  margin: 0;
  padding: 12px 16px;
  border: 1px solid rgba(217, 119, 6, 0.4);
  border-radius: var(--radius);
  background: rgba(217, 119, 6, 0.1);
  color: #b45309;
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.security-note {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 12px 16px;
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.form-actions {
  border-top: 1px solid var(--border);
  padding-top: 18px;
}

.save-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 11px 22px;
  border: 0;
  border-radius: var(--radius);
  background: var(--primary);
  color: #fff;
  font-family: inherit;
  font-size: var(--font-size-sm);
  font-weight: 700;
  cursor: pointer;
}

.inline-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
  align-items: center;
}

.inline-input {
  max-width: 240px;
}

.table-scroll {
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  text-align: start;
}

.data-table th,
.data-table td {
  padding: 11px 10px;
  border-bottom: 1px solid var(--border);
  font-size: var(--font-size-xs);
  white-space: nowrap;
}

.row-actions,
.subbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.mini-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.mini-btn.danger {
  color: var(--error);
}

.sep {
  border: 0;
  border-top: 1px solid var(--border);
}

.tpl-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
}

.tpl-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.checkbox-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--font-size-xs);
}

.checkbox-label input {
  width: auto;
}

.toast {
  position: fixed;
  inset-inline-end: 24px;
  inset-block-end: 24px;
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 14px;
  max-width: 420px;
  padding: 14px 16px;
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.toast-success {
  border: 1px solid rgba(22, 163, 74, 0.35);
  background: #f0fdf4;
  color: #15803d;
}

.toast-error {
  border: 1px solid rgba(185, 28, 28, 0.35);
  background: #fef2f2;
  color: #b91c1c;
}

.toast-close {
  display: grid;
  place-items: center;
  padding: 4px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
</style>
