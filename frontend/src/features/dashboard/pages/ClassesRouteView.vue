<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../../auth/stores/useAuthStore'
import StudentClassesPage from '../../student/pages/StudentClassesPage.vue'
import InstructorClassesPage from '../../instructor/pages/InstructorClassesPage.vue'
import PlaceholderPage from './PlaceholderPage.vue'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()

const hasInstructor = computed(
  () => auth.user?.role === 'instructor' || auth.hasRole('instructor'),
)
const hasStudent = computed(
  () => auth.user?.role === 'student' || auth.hasRole('student'),
)
const isDualRole = computed(() => hasInstructor.value && hasStudent.value)

const activeView = ref<'instructor' | 'student'>(
  route.query.view === 'student' ? 'student' : 'instructor',
)

watch(
  () => route.query.view,
  (next) => {
    if (next === 'student' || next === 'instructor') {
      activeView.value = next
    }
  },
)
</script>

<template>
  <div v-if="isDualRole" class="classes-role-switch" data-test="classes-role-switch">
    <span class="switch-label">{{ t('nav.myClasses') }}:</span>
    <div class="switch-buttons" role="tablist">
      <button
        type="button"
        class="switch-btn"
        :class="{ active: activeView === 'instructor' }"
        data-test="switch-to-instructor-classes"
        @click="activeView = 'instructor'"
      >
        {{ t('roles.instructor') }}
      </button>
      <button
        type="button"
        class="switch-btn"
        :class="{ active: activeView === 'student' }"
        data-test="switch-to-student-classes"
        @click="activeView = 'student'"
      >
        {{ t('roles.student') }}
      </button>
    </div>
  </div>

  <InstructorClassesPage v-if="hasInstructor && (!isDualRole || activeView === 'instructor')" />
  <StudentClassesPage v-else-if="hasStudent" />
  <PlaceholderPage v-else />
</template>

<style scoped>
.classes-role-switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
  padding: 12px 18px;
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-lg);
  background: var(--primary-surface);
}

.switch-label {
  color: var(--primary);
  font-size: var(--font-size-sm);
  font-weight: 700;
}

.switch-buttons {
  display: inline-flex;
  gap: 8px;
}

.switch-btn {
  padding: 7px 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card-bg);
  color: var(--text-muted);
  font-family: inherit;
  font-size: var(--font-size-xs);
  font-weight: 700;
  cursor: pointer;
}

.switch-btn.active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}
</style>
