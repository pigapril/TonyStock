import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FiLock } from 'react-icons/fi';
import './TimeRangeSelector.css';

const TIME_RANGE_KEYS = [
  { value: '1M', key: 'timeRangeSelector.month1' },
  { value: '3M', key: 'timeRangeSelector.month3' },
  { value: '6M', key: 'timeRangeSelector.month6' },
  { value: '1Y', key: 'timeRangeSelector.year1' },
  { value: '3Y', key: 'timeRangeSelector.year3' },
  { value: '5Y', key: 'timeRangeSelector.year5' },
  { value: '10Y', key: 'timeRangeSelector.year10' },
  { value: '20Y', key: 'timeRangeSelector.year20' },
];

function TimeRangeSelector({
  selectedTimeRange,
  handleTimeRangeChange,
  lockedRanges = [],
  onLockedRangeClick
}) {
  const { t } = useTranslation();
  const activeButtonRef = useRef(null);

  useEffect(() => {
    if (typeof activeButtonRef.current?.scrollIntoView === 'function') {
      activeButtonRef.current.scrollIntoView({
        block: 'nearest',
        inline: 'nearest'
      });
    }
  }, [selectedTimeRange]);

  return (
    <div
      className="time-range-selector"
      role="group"
      aria-label={t('timeRangeSelector.ariaLabel')}
    >
      <div className="time-range-selector__pills">
        {TIME_RANGE_KEYS.map((range) => {
          const isLocked = lockedRanges.includes(range.value);
          const isSelected = !isLocked && selectedTimeRange === range.value;

          if (isLocked) {
            return (
              <button
                key={range.value}
                type="button"
                className="time-range-selector__pill is-locked"
                aria-pressed="false"
                aria-label={t('timeRangeSelector.lockedRangeAria', { range: range.value })}
                data-range={range.value}
                data-locked="true"
                onClick={() => onLockedRangeClick?.(range.value)}
              >
                <FiLock className="time-range-selector__lockIcon" aria-hidden="true" />
                <span>{range.value}</span>
              </button>
            );
          }

          return (
            <button
              key={range.value}
              ref={isSelected ? activeButtonRef : undefined}
              type="button"
              className={`time-range-selector__pill${isSelected ? ' is-selected' : ''}`}
              aria-pressed={isSelected}
              aria-label={t(range.key)}
              data-range={range.value}
              onClick={() => handleTimeRangeChange({ target: { value: range.value } })}
            >
              <span>{range.value}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default TimeRangeSelector;
