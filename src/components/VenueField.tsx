import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import {
  CUSTOM_VENUE_VALUE,
  VENUE_CITY,
  findVenueByName,
  getVenuesForSport,
  usesVenueDropdown,
} from '../lib/venues';
import type { Sport } from '../types';

export function VenueField({
  sport,
  value,
  onChange,
  disabled = false,
  idPrefix = 'venue',
}: {
  sport: Sport;
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const isDropdown = usesVenueDropdown(sport);
  const venues = getVenuesForSport(sport);
  const matchedVenue = isDropdown ? findVenueByName(sport, value) : undefined;

  const [customMode, setCustomMode] = useState<boolean>(
    () => isDropdown && Boolean(value.trim()) && !matchedVenue
  );

  useEffect(() => {
    if (!isDropdown) {
      setCustomMode(false);
      return;
    }
    if (!value.trim()) {
      setCustomMode(false);
      return;
    }
    if (findVenueByName(sport, value)) {
      setCustomMode(false);
    } else {
      setCustomMode(true);
    }
  }, [sport, isDropdown]);

  if (!isDropdown) {
    return (
      <div>
        <label
          htmlFor={`${idPrefix}-input`}
          className="text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          Club / Venue Name
        </label>
        <input
          id={`${idPrefix}-input`}
          type="text"
          required
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="e.g. Community Hall / Table Tennis Club"
          className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60 dark:disabled:bg-slate-800/50"
        />
      </div>
    );
  }

  const selectValue = customMode
    ? CUSTOM_VENUE_VALUE
    : matchedVenue
    ? matchedVenue.name
    : '';

  return (
    <div className="space-y-2">
      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`${idPrefix}-select`}
            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Venue ({VENUE_CITY})
          </label>
          <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
            {venues.length} courts · Dec 2026
          </span>
        </div>

        <select
          id={`${idPrefix}-select`}
          required={!customMode}
          disabled={disabled}
          value={selectValue}
          onChange={(e) => {
            const picked = e.target.value;
            if (picked === CUSTOM_VENUE_VALUE) {
              setCustomMode(true);
              if (matchedVenue) {
                onChange('');
              }
            } else {
              setCustomMode(false);
              onChange(picked);
            }
          }}
          className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60 dark:disabled:bg-slate-800/50"
        >
          <option value="">
            Select a Medan {sport === 'padel' ? 'Padel' : 'Tennis'} court...
          </option>
          {venues.map((v) => (
            <option key={v.id} value={v.name}>
              {v.name} — {v.area}
            </option>
          ))}
          <option value={CUSTOM_VENUE_VALUE}>Other (Custom Venue)...</option>
        </select>

        {matchedVenue && !customMode && (
          <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
            <span>{matchedVenue.address}</span>
          </p>
        )}
      </div>

      {customMode && (
        <div>
          <label
            htmlFor={`${idPrefix}-custom-input`}
            className="text-[11px] font-semibold text-slate-600 dark:text-slate-400"
          >
            Custom Venue Name
          </label>
          <input
            id={`${idPrefix}-custom-input`}
            type="text"
            required
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={`Enter ${sport === 'padel' ? 'padel' : 'tennis'} venue name...`}
            className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60 dark:disabled:bg-slate-800/50"
          />
        </div>
      )}
    </div>
  );
}
