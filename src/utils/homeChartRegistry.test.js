const mockRegister = jest.fn();
const mockDateOverride = jest.fn();

jest.mock('chart.js', () => ({
  Chart: {
    register: mockRegister
  },
  _adapters: {
    _date: {
      override: mockDateOverride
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

describe('homeChartRegistry', () => {
  beforeEach(() => {
    jest.resetModules();
    mockRegister.mockClear();
    mockDateOverride.mockClear();
  });

  it('registers only the explicitly required chart modules', () => {
    jest.isolateModules(() => {
      const { ensureHomeChartsRegistered, HOME_CHART_MODULES } = require('./homeChartRegistry');

      expect(HOME_CHART_MODULES.map((module) => module.id)).toEqual([
        'LineController',
        'LineElement',
        'PointElement',
        'LinearScale',
        'TimeScale',
        'Tooltip',
        'Legend',
        'Filler'
      ]);

      ensureHomeChartsRegistered();
      ensureHomeChartsRegistered();
    });

    expect(mockRegister).toHaveBeenCalledTimes(1);
    expect(mockRegister.mock.calls[0]).toHaveLength(8);
    expect(mockDateOverride).toHaveBeenCalledTimes(1);
    expect(mockDateOverride.mock.calls[0][0]._id).toBe('date-fns');
  });
});
