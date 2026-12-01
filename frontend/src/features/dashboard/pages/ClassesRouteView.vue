<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '../../auth/stores/useAuthStore'
import StudentClassesPage from '../../student/pages/StudentClassesPage.vue'
import PlaceholderPage from './PlaceholderPage.vue'

const auth = useAuthStore()
const isStudent = computed(() => auth.user?.role === 'student')
</script>

<template>
  <StudentClassesPage v-if="isStudent" />
  <PlaceholderPage v-else />
</template>
