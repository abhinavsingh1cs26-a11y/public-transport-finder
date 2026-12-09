import { Clock } from 'lucide-react';
import { useState } from 'react';
import type { Departure, Weekday, WeekdayFilter } from '../types/transport.ts';

interface ScheduleTableProps {
  departures: Departure[];
  initialFilter?: WeekdayFilter;
  compact?: boolean;
}

const WEEKDAY_ORDER: Weekday[] = ['Mon-Fri', 'Saturday', 'Sunday'];

export function ScheduleTable({
  departures,
  initialFilter = 'ALL',
  compact = false,
}: ScheduleTableProps) {
  const [filter, setFilter] = useState<WeekdayFilter>(initialFilter);

  const filterOptions: Array<{ value: WeekdayFilter; label: string }> = [
    { value: 'ALL', label: 'All Days' },
    { value: 'Mon-Fri', label: 'Mon-Fri' },
    { value: 'Saturday', label: 'Saturday' },
    { value: 'Sunday', label: 'Sunday' },
  ];

  const activeGroups = WEEKDAY_ORDER.filter((day) =>
    filter === 'ALL' ? true : day === filter
  ).map((day) => ({
    day,
    times: departures.filter((d) => d.weekday === day).map((d) => d.time),
  }));

  const hasAnyDepartures = activeGroups.some((g) => g.times.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <Clock className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
          <span>Static Schedule</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="text-slate-500 font-normal">
            Published timetable (not live GPS)
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter departures by service day"
          className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
        >
          {filterOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setFilter(option.value)}
              className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 ${
                filter === option.value
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {!hasAnyDepartures ? (
        <p className="py-4 text-sm text-slate-500">
          No static departures match the selected day filter.
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {activeGroups.map((group) => (
            <div
              key={group.day}
              className={`grid grid-cols-1 gap-2 ${
                compact ? 'py-2.5 sm:grid-cols-[100px_1fr]' : 'py-3 sm:grid-cols-[120px_1fr]'
              } sm:items-start`}
            >
              <div className="text-xs font-semibold text-slate-700 pt-0.5">
                {group.day}
              </div>
              {group.times.length === 0 ? (
                <div className="text-xs text-slate-400">No scheduled service</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {group.times.map((time) => (
                    <span
                      key={`${group.day}-${time}`}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-medium text-slate-800 tabular-nums"
                    >
                      {time}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
