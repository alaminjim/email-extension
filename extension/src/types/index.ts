export type WorkflowStage = 'PAGE' | 'EXTRACT' | 'IDENTIFY' | 'CLEAN' | 'RESULTS';

export type StageStatus = 'idle' | 'running' | 'success' | 'error';

export interface PipelineNodeState {
  stage: WorkflowStage;
  label: string;
  description: string;
  status: StageStatus;
  detail?: string;
}

export interface EmailItem {
  email: string;
  name?: string;
  phone?: string;
  address?: string;
  /** Primary discovery source (shown in the UI) */
  source?: string;
  /** ALL sources/methods that discovered this email occurrence */
  sources?: string[];
  /** Optional profile/detail URL (e.g. a teacher's public profile page) */
  profileUrl?: string;
  /** 'email' (default) or 'phone' — distinguishes standalone phone discoveries */
  type?: 'email' | 'phone';
}

export interface ScanResults {
  url: string;
  title: string;
  emails: EmailItem[];
  timestamp: number;
}

export type ExtensionMessage =
  | { type: 'TOGGLE_DRAWER' }
  | { type: 'START_SCAN' }
  | { type: 'SCAN_COMPLETE'; payload: ScanResults };
