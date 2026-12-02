const mockRegister = jest.fn();

jest.mock('chart.js', () => ({
  Chart: {
    register: mockRegister
  },
  _adapters: {
    _date: {
      override: jest.fn()
    }
  },
  Filler: { id: 'Filler' },
  Legend: { id: 'Legend' },
  LineController: { id: 'LineController' },
  LineElement: { id: 'LineElement' },
  LinearScale: { id: 'LinearScale' },
  PointElement: { id: 'PointElement' },
  TimeScale: { id: 'TimeScale' },
  Tooltip: { id: 'Tooltip' }
}));

jest.mock('chartjs-plugin-annotation', () => ({ id: 'annotationPlugin' }));

describe('chartAnnotationRegistry', () => {
  beforeEach(() => {
    jest.resetModules();
    mockRegister.mockClear();
  });

  it('registers the annotation plugin after the shared chart modules and only once', () => {
    jest.isolateModules(() => {
      const { ensureChartAnnotationRegistered } = require('./chartAnnotationRegistry');

      ensureChartAnnotationRegistered();
      ensureChartAnnotationRegistered();
    });

    expect(mockRegister).toHaveBeenCalledTimes(2);
    expect(mockRegister.mock.calls[0].map((module) => module.id)).toEqual([
      'LineController',
      'LineElement',
      'PointElement',
      'LinearScale',
      'TimeScale',
      'Tooltip',
      'Legend',
      'Filler'
    ]);
    expect(mockRegister.mock.calls[1]).toEqual([{ id: 'annotationPlugin' }]);
  });
});
