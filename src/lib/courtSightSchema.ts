export const COURTSIGHT_SCHEMA_ID = 'courtsight.matchup.v1' as const;
export const COURTSIGHT_SCHEMA_VERSION = 2 as const;
export const COURTSIGHT_MAX_EVENTS = 2500;
export const COURTSIGHT_MAX_HEATMAP_IMAGE_CHARS = 240_000;

/**
 * Canonical ITF Tennis Court geometry in meters (matches `courtsight/config.py`).
 * Origin (0, 0) = far-left doubles corner; +X = left->right; +Y = far->near baseline.
 */
export const ITF_COURT = {
  widthDoublesM: 10.97,
  widthSinglesM: 8.23,
  alleyWidthM: 1.37,
  lengthM: 23.77,
  netYM: 11.885,
  farServiceYM: 5.485,
  nearServiceYM: 18.285,
  centerXM: 5.485,
  defaultPadXM: 2.6,
  defaultPadYM: 3.2,
  defaultGridCols: 36,
  defaultGridRows: 72,
} as const;

/**
 * Raw standardized JSON payload produced by `courtsight` (`matchup_export.json`).
 */
export interface CourtSightExportV1 {
  schema: typeof COURTSIGHT_SCHEMA_ID;
  schema_version: number;
  exported_at?: string;
  source_app?: string;
  match?: {
    mode?: string;
    near_hand?: string;
    far_hand?: string;
    near_player_name?: string;
    far_player_name?: string;
    fps?: number;
    total_frames?: number;
    duration_sec?: number;
    ball_raw_coverage_pct?: number;
    ball_kalman_coverage_pct?: number;
    audio_impulses_found?: number;
  };
  court?: {
    standard?: string;
    width_doubles_m?: number;
    width_singles_m?: number;
    alley_width_m?: number;
    length_m?: number;
    net_y_m?: number;
    far_service_y_m?: number;
    near_service_y_m?: number;
    pad_x_m?: number;
    pad_y_m?: number;
  };
  summary?: {
    total_rallies?: number;
    avg_rally_shots?: number;
    avg_rally_duration_sec?: number;
    total_bounces?: number;
    bounces_in?: number;
    bounces_out?: number;
    bounces_fault?: number;
    in_percentage?: number;
    serves_called?: number;
    serves_in?: number;
    serves_fault?: number;
    serve_in_percentage?: number;
    total_hits?: number;
    avg_shot_speed_kmh?: number;
    max_shot_speed_kmh?: number;
    avg_serve_speed_kmh?: number;
    max_serve_speed_kmh?: number;
    stroke_breakdown?: Record<string, number>;
    outcome_breakdown?: Record<string, number>;
  };
  sides?: {
    near?: Record<string, unknown>;
    far?: Record<string, unknown>;
  };
  tactical?: {
    bounce_zones?: {
      near?: Record<string, number>;
      far?: Record<string, number>;
    };
    serve_placement?: {
      near?: Record<string, number>;
      far?: Record<string, number>;
    };
    shot_directions?: {
      near?: Record<string, number>;
      far?: Record<string, number>;
    };
    rally_distribution?: Record<string, number>;
  };
  quality?: {
    trust_score?: number;
    trust_grade?: string;
    reproj_error_px?: number;
    max_drift_px?: number;
    far_baseline_err_cm?: number;
    near_baseline_err_cm?: number;
    close_call_count?: number;
    speed_summary?: string;
    warnings?: string[];
  };
  heatmaps?: {
    grid_cols?: number;
    grid_rows?: number;
    bounds?: {
      x_min?: number;
      x_max?: number;
      y_min?: number;
      y_max?: number;
    };
    player_coverage?: {
      all?: number[];
      near?: number[];
      far?: number[];
    };
  };
  events?: Array<Record<string, unknown>>;
  rallies?: Array<Record<string, unknown>>;
  movement_buckets?: Array<Record<string, unknown>>;
}
