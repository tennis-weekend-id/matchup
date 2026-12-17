import { describe, expect, it } from 'vitest';
import {
  computeEventDensityGrid,
  formatChangeoverTimestamps,
  getSideTeamLabel,
  intensityToInfernoRgba,
  parseChangeoverTimestamps,
  resolveTeamAtTime,
} from '../courtHeatmapMath';
import {
  extractHeatmapDataUrlFromHtml,
  parseCourtSightEventsCsv,
  parseCourtSightJson,
  parseCourtSightTextPayloads,
} from '../courtSightParser';
import { COURTSIGHT_SCHEMA_ID } from '../courtSightSchema';

describe('courtSightParser', () => {
  it('parses standardized courtsight.matchup.v1 JSON payload', () => {
    const gridAll = new Array(36 * 72).fill(0);
    gridAll[100] = 100;
    const gridNear = new Array(36 * 72).fill(0);
    gridNear[200] = 80;
    const gridFar = new Array(36 * 72).fill(0);
    gridFar[10] = 90;

    const v1 = {
      schema: COURTSIGHT_SCHEMA_ID,
      schema_version: 1,
      exported_at: '2026-12-13T09:40:00Z',
      match: {
        mode: 'singles',
        near_hand: 'right',
        far_hand: 'left',
        fps: 60,
        total_frames: 6000,
        duration_sec: 100,
      },
      summary: {
        total_rallies: 12,
        avg_rally_shots: 4.5,
        avg_rally_duration_sec: 6.2,
        total_bounces: 40,
        bounces_in: 34,
        bounces_out: 4,
        bounces_fault: 2,
        in_percentage: 85.0,
        serves_called: 12,
        serves_in: 10,
        serves_fault: 2,
        serve_in_percentage: 83.3,
        total_hits: 54,
        avg_shot_speed_kmh: 102.4,
        max_shot_speed_kmh: 164.0,
        avg_serve_speed_kmh: 142.0,
        max_serve_speed_kmh: 171.5,
        stroke_breakdown: { Serve: 12, Forehand: 25, Backhand: 17 },
        outcome_breakdown: { 'Winner / Point': 8, 'Out / Error': 4 },
      },
      sides: {
        near: {
          frames_tracked: 3000,
          distance_run_m: 312.5,
          max_sprint_kmh: 18.4,
          net_approach_pct: 12.0,
          avg_depth_from_baseline_m: -0.35,
          total_shots: 28,
          avg_shot_speed_kmh: 104.2,
          max_shot_speed_kmh: 164.0,
          stroke_breakdown: { Serve: 6, Forehand: 14, Backhand: 8 },
        },
        far: {
          frames_tracked: 2900,
          distance_run_m: 298.1,
          max_sprint_kmh: 17.9,
          net_approach_pct: 8.5,
          avg_depth_from_baseline_m: -0.62,
          total_shots: 26,
          avg_shot_speed_kmh: 99.8,
          max_shot_speed_kmh: 151.0,
          stroke_breakdown: { Serve: 6, Forehand: 11, Backhand: 9 },
        },
      },
      heatmaps: {
        grid_cols: 36,
        grid_rows: 72,
        bounds: { x_min: -2.6, x_max: 13.57, y_min: -3.2, y_max: 26.97 },
        player_coverage: {
          all: gridAll,
          near: gridNear,
          far: gridFar,
        },
      },
      events: [
        {
          t: 4.5,
          type: 'BOUNCE',
          side: 'far',
          x: 3.5,
          y: 7.4,
          call: 'IN',
          stroke: 'Serve',
          speed_kmh: 152.3,
          margin_cm: 64.1,
          is_serve: true,
        },
        {
          t: 5.1,
          type: 'HIT',
          side: 'far',
          x: 2.8,
          y: 1.2,
          stroke: 'Forehand',
          speed_kmh: 118.4,
        },
      ],
      rallies: [
        {
          rally_id: 1,
          start_sec: 3.5,
          end_sec: 11.2,
          duration_sec: 7.7,
          shot_count: 5,
          bounce_count: 4,
          last_call: 'IN',
          outcome: 'Winner / Point',
          max_speed_kmh: 152.3,
        },
      ],
    };

    const parsed = parseCourtSightJson(JSON.stringify(v1));
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.mode).toBe('singles');
    expect(parsed.inPercentage).toBe(85);
    expect(parsed.heatmaps?.playerCoverage.all).toHaveLength(36 * 72);
    expect(parsed.heatmaps?.playerCoverage.all[100]).toBe(100);
    expect(parsed.courtPoints).toHaveLength(2);
    expect(parsed.courtPoints[0]).toMatchObject({
      type: 'BOUNCE',
      side: 'far',
      call: 'IN',
      isServe: true,
      speedKmh: 152.3,
    });
    expect(parsed.sides.near.distanceRunM).toBe(312.5);
    expect(parsed.rallies).toHaveLength(1);
  });

  it('parses legacy match_stats.json and merges uncapped match_events.csv', () => {
    const legacyStats = {
      mode: 'doubles',
      total_rallies: 3,
      total_bounces: 4,
      bounces_in: 3,
      bounces_out: 1,
      bounces_fault: 0,
      in_percentage: 75.0,
      total_hits: 5,
      player_stats: {
        Player_Near: { distance_run_m: 120.4, total_shots: 3 },
        Player_Far: { distance_run_m: 115.2, total_shots: 2 },
      },
      events_preview: [
        {
          event_type: 'BOUNCE',
          time_sec: 1.2,
          court_x: 4.1,
          court_y: 8.2,
          player: 'Far_Court',
          call: 'IN',
          margin_cm: 45.0,
        },
      ],
      rallies: [],
    };

    const csvText = [
      'frame_idx,time_sec,event_type,player,stroke,speed_kmh,speed_mph,call,margin_cm,court_x,court_y,is_serve,audio_confirmed',
      '72,1.2,BOUNCE,Far_Court,,112.5,69.9,IN,45.0,4.1,8.2,False,False',
      '110,1.83,HIT,Player_Near,Forehand,124.0,77.0,,0.0,6.2,21.4,False,True',
    ].join('\n');

    const result = parseCourtSightTextPayloads({
      jsonFiles: [{ name: 'match_stats.json', text: JSON.stringify(legacyStats) }],
      csvFiles: [{ name: 'match_events.csv', text: csvText }],
    });

    expect(result.payload.mode).toBe('doubles');
    expect(result.payload.courtPoints).toHaveLength(2);
    expect(result.payload.courtPoints[1]).toMatchObject({
      type: 'HIT',
      side: 'near',
      stroke: 'Forehand',
      speedKmh: 124,
    });
    expect(result.detectedFiles).toEqual(['match_stats.json', 'match_events.csv']);
  });

  it('extracts embedded heatmap PNG from match_report.html', () => {
    const html =
      '<html><body><img src="data:image/png;base64,iVBORw0KGgo=" alt="2D Court Heatmap" /></body></html>';
    expect(extractHeatmapDataUrlFromHtml(html)).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    );
  });

  it('rejects unrelated JSON files', () => {
    expect(() => parseCourtSightJson(JSON.stringify({ hello: 'world' }))).toThrow(
      /does not match/i
    );
    expect(parseCourtSightEventsCsv('invalid')).toEqual([]);
  });
});

describe('courtHeatmapMath', () => {
  it('computes bounded [0..100] density grids and maps team labels', () => {
    const grid = computeEventDensityGrid(
      [
        { x: 5.485, y: 18.0 },
        { x: 5.5, y: 18.2 },
      ],
      undefined,
      36,
      72
    );
    expect(grid).toHaveLength(36 * 72);
    expect(Math.max(...grid)).toBe(100);
    expect(Math.min(...grid)).toBe(0);

    const [r, g, b, a] = intensityToInfernoRgba(100);
    expect(r).toBeGreaterThan(200);
    expect(g).toBeGreaterThan(200);
    expect(b).toBeGreaterThan(0);
    expect(a).toBeGreaterThan(150);
    expect(intensityToInfernoRgba(0)).toEqual([0, 0, 0, 0]);

    expect(getSideTeamLabel('near', 'B', ['Alice'], ['Bob'])).toEqual({
      team: 'B',
      label: 'Bob',
    });
    expect(getSideTeamLabel('far', 'B', ['Alice'], ['Bob'])).toEqual({
      team: 'A',
      label: 'Alice',
    });

    // Changeover timestamp helpers & team attribution across switches
    expect(parseChangeoverTimestamps('04:20, 9:05, 15')).toEqual([15, 260, 545]);
    expect(formatChangeoverTimestamps([260, 545])).toBe('04:20, 09:05');
    expect(resolveTeamAtTime('near', 100, 'A', [260, 545])).toBe('A');
    expect(resolveTeamAtTime('near', 300, 'A', [260, 545])).toBe('B');
    expect(resolveTeamAtTime('near', 600, 'A', [260, 545])).toBe('A');
  });

  it('parses quality & tactical blocks and computes tactical fallback when missing', () => {
    const withQuality = {
      schema: COURTSIGHT_SCHEMA_ID,
      schema_version: 1,
      match: { mode: 'doubles', duration_sec: 120 },
      summary: { total_bounces: 2, bounces_in: 2, total_hits: 2, total_rallies: 1 },
      sides: {
        near: { partners_tracked: 2, distance_run_m: 140.5, total_shots: 4 },
        far: { partners_tracked: 2, distance_run_m: 132.1, total_shots: 3 },
      },
      quality: {
        trust_score: 88,
        trust_grade: 'HIGH',
        reproj_error_px: 1.9,
        far_baseline_err_cm: 16.5,
        near_baseline_err_cm: 3.8,
        close_call_count: 1,
        warnings: ['Camera drift not checked: Not checked'],
      },
      events: [
        {
          t: 1.0,
          type: 'HIT',
          side: 'near',
          x: 6.8,
          y: 23.4,
          stroke: 'Serve',
          is_serve: true,
        },
        {
          t: 1.5,
          type: 'BOUNCE',
          side: 'far',
          x: 4.8,
          y: 8.1,
          call: 'IN',
          is_serve: true,
        },
        {
          t: 2.2,
          type: 'HIT',
          side: 'far',
          x: 2.3,
          y: 1.0,
          stroke: 'Forehand',
        },
        {
          t: 2.9,
          type: 'BOUNCE',
          side: 'near',
          x: 8.4,
          y: 21.8,
          call: 'IN',
        },
      ],
      rallies: [{ rally_id: 1, start_sec: 0.5, end_sec: 4.5, duration_sec: 4.0, shot_count: 2 }],
    };

    const parsed = parseCourtSightJson(JSON.stringify(withQuality));
    expect(parsed.sides.near.partnersTracked).toBe(2);
    expect(parsed.quality).toMatchObject({
      trustScore: 88,
      trustGrade: 'HIGH',
      farBaselineErrCm: 16.5,
      nearBaselineErrCm: 3.8,
      closeCallCount: 1,
    });
    expect(parsed.tactical?.servePlacement.near.deuceIn).toBe(1);
    expect(parsed.tactical?.servePlacement.near.t).toBe(1);
    expect(parsed.tactical?.shotDirections.far.crosscourt).toBe(1);
    expect(parsed.tactical?.bounceZones.near.deep).toBe(1);
    expect(parsed.tactical?.rallyDistribution.len1_2).toBe(1);
  });

  it('parses schema_version 2 movement_buckets, player name hints, and rally attribution', () => {
    const v2 = {
      schema: COURTSIGHT_SCHEMA_ID,
      schema_version: 2,
      match: {
        mode: 'singles',
        duration_sec: 30,
        near_player_name: 'Alice',
        far_player_name: 'Bob',
      },
      summary: { total_bounces: 1, bounces_in: 1, total_hits: 1, total_rallies: 1 },
      sides: {
        near: {
          frames_tracked: 100,
          distance_run_m: 42.3,
          total_shots: 1,
          serves_total: 1,
          serves_in: 1,
          aces: 1,
          winners: 1,
          rallies_won: 1,
        },
        far: { frames_tracked: 90, distance_run_m: 31.0, total_shots: 0 },
      },
      rallies: [
        {
          rally_id: 1,
          start_sec: 1.0,
          end_sec: 2.5,
          duration_sec: 1.5,
          shot_count: 1,
          bounce_count: 1,
          last_call: 'IN',
          outcome: 'Ace',
          max_speed_kmh: 172,
          server_side: 'near',
          last_hit_side: 'near',
          winner_side: 'near',
        },
      ],
      movement_buckets: [
        {
          t0: 0,
          t1: 15,
          near: { frames: 100, dist_m: 42.3, net_frames: 12, depth_sum_m: 55.0, max_sprint_kmh: 19.5 },
          far: { frames: 90, dist_m: 31.0, net_frames: 4, depth_sum_m: 30.0, max_sprint_kmh: 16.0 },
        },
      ],
      events: [],
    };
    const parsed = parseCourtSightJson(JSON.stringify(v2));
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.nearPlayerName).toBe('Alice');
    expect(parsed.farPlayerName).toBe('Bob');
    expect(parsed.sides.near.aces).toBe(1);
    expect(parsed.sides.near.servesIn).toBe(1);
    expect(parsed.rallies[0].winnerSide).toBe('near');
    expect(parsed.movementBuckets).toHaveLength(1);
    expect(parsed.movementBuckets?.[0].near.distM).toBe(42.3);
  });
});
