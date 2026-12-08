<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '../../auth/stores/useAuthStore'
import StudentClassesPage from '../../student/pages/StudentClassesPage.vue'
import InstructorClassesPage from '../../instructor/pages/InstructorClassesPage.vue'
import PlaceholderPage from './PlaceholderPage.vue'

const auth = useAuthStore()
const isStudent = computed(() => auth.user?.role === 'student' || (auth.hasRole('student') && !auth.hasRole('instructor')))
const isInstructor = computed(() => auth.user?.role === 'instructor' || auth.hasRole('instructor'))
</script>

<template>
  <InstructorClassesPage v-if="isInstructor" />
  <StudentClassesPage v-else-if="isStudent" />
  <PlaceholderPage v-else />
</template>
