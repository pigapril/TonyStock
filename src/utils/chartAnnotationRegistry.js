import { Chart as ChartJS } from 'chart.js';
import annotationPlugin from 'chartjs-plugin-annotation';

import { ensureHomeChartsRegistered } from './homeChartRegistry';

let isAnnotationRegistered = false;

export function ensureChartAnnotationRegistered() {
  ensureHomeChartsRegistered();

  if (isAnnotationRegistered) {
    return;
  }

  ChartJS.register(annotationPlugin);
  isAnnotationRegistered = true;
}
