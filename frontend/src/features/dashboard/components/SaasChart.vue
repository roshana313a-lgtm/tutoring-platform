<script setup lang="ts">
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartConfiguration,
  type ChartData,
  type ChartOptions,
} from 'chart.js'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
)

const props = defineProps<{
  type: 'line' | 'bar'
  data: ChartData<'line' | 'bar'>
  options?: ChartOptions<'line' | 'bar'>
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let instance: Chart<'line' | 'bar'> | null = null

function renderChart(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = canvas.getContext('2d')
  } catch {
    ctx = null
  }
  if (!ctx) return

  if (instance) {
    instance.destroy()
    instance = null
  }

  const config: ChartConfiguration<'line' | 'bar'> = {
    type: props.type,
    data: props.data,
    options: props.options,
  }
  instance = new Chart(ctx, config)
}

onMounted(renderChart)
watch(
  () => [props.type, props.data, props.options],
  () => {
    renderChart()
  },
  { deep: true },
)

onBeforeUnmount(() => {
  if (instance) {
    instance.destroy()
    instance = null
  }
})
</script>

<template>
  <div class="saas-chart-container">
    <canvas ref="canvasRef"></canvas>
  </div>
</template>

<style scoped>
.saas-chart-container {
  position: relative;
  width: 100%;
  height: 100%;
}
</style>
