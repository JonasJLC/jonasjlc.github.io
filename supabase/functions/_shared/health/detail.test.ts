// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
// Made-up days in the shape of Garmin's Personal API (OpenAPI types) and Oura API v2.
import assert from 'node:assert/strict';
import { typeKey, wallClock, within } from './detail.ts';
import { batteryCurve, garminDetails, NO_EXTRAS as NO_GARMIN } from './garmin-detail.ts';
import { NO_EXTRAS as NO_OURA, ouraDetails } from './oura-detail.ts';

Deno.test('values out of range or of the wrong type are left out, never 0', () => {
  assert.equal(within(400, 1, 300), undefined);
  assert.equal(within('52', 1, 300), undefined);
  assert.equal(within(null, 1, 300), undefined);
  assert.equal(within(14.26, 5, 40, 1), 14.3);
});

Deno.test('wall clock: text, text with an offset and epoch milliseconds that already carry the offset', () => {
  assert.equal(wallClock('2026-12-23T23:41:00.0'), '2026-12-23T23:41');
  assert.equal(wallClock('2026-12-23 17:01:18'), '2026-12-23T17:01');
  assert.equal(wallClock('2026-12-23T23:05:14+01:00'), '2026-12-23T23:05');
  assert.equal(wallClock(Date.parse('2026-12-23T23:41:00Z')), '2026-12-23T23:41');
  assert.equal(wallClock('i nat'), undefined);
  assert.equal(typeKey('Strength Training'), 'strength_training');
  assert.equal(typeKey('crossCountrySkiing'), 'cross_country_skiing');
  assert.equal(typeKey(undefined), 'other');
});

const SLEEP = {
  calendarDate: '2026-12-24', sleepTimeSeconds: 27_000, deepSleepSeconds: 5400, lightSleepSeconds: 15_600, remSleepSeconds: 6000, awakeSleepSeconds: 900,
  sleepStartTimestampLocal: '2026-12-23T23:10:00.0', sleepEndTimestampLocal: '2026-12-24T06:55:00.0',
  averageSpO2Value: 95.4, averageRespirationValue: 14, sleepNeed: { baseline: 470, actual: 490 },
};
const BATTERY = {
  date: '2026-12-24', startTimestampGMT: '2026-12-23T23:00:00.0', startTimestampLocal: '2026-12-24T00:00:00.0',
  bodyBatteryValueDescriptorDTOList: [
    { bodyBatteryValueDescriptorIndex: 0, bodyBatteryValueDescriptorKey: 'timestamp' },
    { bodyBatteryValueDescriptorIndex: 1, bodyBatteryValueDescriptorKey: 'bodyBatteryLevel' },
  ],
  bodyBatteryValuesArray: [[Date.parse('2026-12-24T06:00:00Z'), 82], [Date.parse('2026-12-23T23:30:00Z'), 30], [Date.parse('2026-12-24T12:00:00Z'), null]],
};

Deno.test('Garmin: one day from sleep, summary, HRV, Body Battery, VO2 max and activities', () => {
  const d = garminDetails([SLEEP], {
    summaries: [{
      calendarDate: '2026-12-24', heartRate: { restingValue: 48 }, intensityMinutes: { moderate: 20, vigorous: 32 },
      calories: { burnedActive: 640, burnedTotal: 2700 }, movement: { floorsAscended: { value: 12 } },
      stress: { avgLevel: 31, restDurationInMillis: 7_200_000, highStressDurationInMillis: 1_800_000 },
      bodyBattery: { minValue: 28, maxValue: 84, chargedValue: 56, drainedValue: 40, latestValue: 44 },
    }],
    hrv: [{ calendarDate: '2026-12-24', lastNightAvg: 58, baseline: { balancedLow: 50, balancedUpper: 68 } }],
    battery: [BATTERY],
    vo2: [{ generic: { calendarDate: '2026-12-24', vo2MaxPreciseValue: 51.3, vo2MaxValue: 51 } }],
    activities: [{ startTimeLocal: '2026-12-24 08:10:00', activityType: { typeKey: 'running' }, duration: 2700.4, calories: 510, distance: 8000, averageHR: 151, maxHR: 172, activityTrainingLoad: 118.4 }],
  }, '2026-12-17').get('2026-12-24')!;
  assert.deepEqual(d.sleep_detail, { asleep: 450, deep: 90, light: 260, rem: 100, awake: 15, start: '2026-12-23T23:10', end: '2026-12-24T06:55', need: 490 });
  assert.deepEqual(d.recovery, { hrv: 58, hrv_low: 50, hrv_high: 68, rhr: 48, resp: 14, spo2: 95.4, battery_wake: 82 });
  assert.deepEqual(d.stress, { avg: 31, high: 30, rest: 120, battery: 44, battery_high: 84, battery_low: 28, charged: 56, drained: 40, curve: [[30, 30], [420, 82]] });
  assert.deepEqual(d.training, {
    moderate: 20, vigorous: 32, active_kcal: 640, total_kcal: 2700, floors: 12, vo2max: 51.3,
    workouts: [{ type: 'running', start: '2026-12-24T08:10', min: 45, kcal: 510, distance: 8000, hr: 151, hr_max: 172, load: 118 }],
  });
});

Deno.test('Garmin: a night without the device has no sleep fields, and old days keep no curve', () => {
  const m = garminDetails([{ ...SLEEP, sleepTimeSeconds: 0 }], { ...NO_GARMIN, battery: [BATTERY] }, '2026-12-25');
  assert.deepEqual(m.get('2026-12-24'), undefined);
  assert.equal(garminDetails([SLEEP], { ...NO_GARMIN, battery: [BATTERY] }, '2026-12-25').get('2026-12-24')!.stress, undefined);
});

Deno.test('Garmin: an unknown Body Battery layout gives no curve instead of wrong numbers', () => {
  assert.deepEqual(batteryCurve({ ...BATTERY, bodyBatteryValueDescriptorDTOList: null }, '2026-12-24'), []);
  assert.deepEqual(batteryCurve(undefined, '2026-12-24'), []);
});

const NIGHT = {
  day: '2026-12-24', type: 'long_sleep', total_sleep_duration: 26_400, deep_sleep_duration: 4800, light_sleep_duration: 15_000, rem_sleep_duration: 6600,
  awake_time: 2400, latency: 540, efficiency: 91, bedtime_start: '2026-12-23T22:50:00+01:00', bedtime_end: '2026-12-24T06:50:00+01:00',
  average_hrv: 44, lowest_heart_rate: 52, average_breath: 14.625, sleep_phase_5_min: '442211123334',
};

Deno.test('Oura: the long sleep is the night, naps are added up, and readiness gives the temperature', () => {
  const d = ouraDetails([{ day: '2026-12-24', medium_activity_time: 2400, high_activity_time: 600, active_calories: 420, total_calories: 2150 }], {
    ...NO_OURA,
    nights: [{ day: '2026-12-24', type: 'late_nap', total_sleep_duration: 1500 }, NIGHT],
    readiness: [{ day: '2026-12-24', score: 78, temperature_deviation: -0.12 }],
  }).get('2026-12-24')!;
  assert.deepEqual(d.sleep_detail, {
    asleep: 440, deep: 80, light: 250, rem: 110, awake: 40, nap: 25, latency: 9, efficiency: 91,
    start: '2026-12-23T22:50', end: '2026-12-24T06:50', hypno: '442211123334',
  });
  assert.deepEqual(d.recovery, { hrv: 44, rhr: 52, resp: 14.6, temp: -0.12, readiness: 78 });
  assert.deepEqual(d.training, { moderate: 40, vigorous: 10, active_kcal: 420, total_kcal: 2150 });
  assert.equal(d.stress, undefined);
});

Deno.test('Oura: the extra scopes add stress, blood oxygen, VO2 max, cardio age and workouts', () => {
  const d = ouraDetails([], {
    ...NO_OURA,
    workouts: [{ day: '2026-12-24', activity: 'cycling', start_datetime: '2026-12-24T08:00:00+01:00', end_datetime: '2026-12-24T08:40:00+01:00', calories: 300 }],
    spo2: [{ day: '2026-12-24', spo2_percentage: { average: 97.31 } }],
    stress: [{ day: '2026-12-24', stress_high: 5400, recovery_high: 3600 }],
    resilience: [{ day: '2026-12-24', level: 'solid' }],
    vo2: [{ day: '2026-12-24', vo2_max: 41 }],
    cardio: [{ day: '2026-12-24', vascular_age: 31 }],
  }).get('2026-12-24')!;
  assert.deepEqual(d, {
    recovery: { spo2: 97.3 },
    stress: { high: 90, rest: 60, resilience: 'solid' },
    training: { vo2max: 41, fitness_age: 31, workouts: [{ type: 'cycling', start: '2026-12-24T08:00', min: 40, kcal: 300 }] },
  });
});
