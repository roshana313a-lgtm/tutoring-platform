<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '../../auth/stores/useAuthStore'
import StudentClassesPage from '../../student/pages/StudentClassesPage.vue'
import InstructorClassesPage from '../../instructor/pages/InstructorClassesPage.vue'
import PlaceholderPage from './PlaceholderPage.vue'

const auth = useAuthStore()
const isStudent = computed(() => auth.user?.role === 'student')
const isInstructor = computed(() => auth.user?.role === 'instructor')
</script>

<template>
  <StudentClassesPage v-if="isStudent" />
  <InstructorClassesPage v-else-if="isInstructor" />
  <PlaceholderPage v-else />
</template>
