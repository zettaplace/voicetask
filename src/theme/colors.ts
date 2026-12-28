export interface ThemePalette {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceSecondary: string;
  surfaceElevated: string;
  primary: string;
  primarySoft: string;
  primaryTextOnColor: string;
  accent: string;
  accentSoft: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;
  shadowColor: string;
  overlay: string;
}

export const LIGHT_THEME: ThemePalette = {
  isDark: false,
  background: '#F4F8FB',
  surface: '#FFFFFF',
  surfaceSecondary: '#EEF4F9',
  surfaceElevated: '#FFFFFF',
  primary: '#0284C7',
  primarySoft: '#E0F2FE',
  primaryTextOnColor: '#FFFFFF',
  accent: '#0D9488',
  accentSoft: '#CCFBF1',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  success: '#059669',
  successSoft: '#D1FAE5',
  shadowColor: '#0F172A',
  overlay: 'rgba(15, 23, 42, 0.48)',
};

export const DARK_THEME: ThemePalette = {
  isDark: true,
  background: '#0B1120',
  surface: '#131C31',
  surfaceSecondary: '#1B2740',
  surfaceElevated: '#1E2B45',
  primary: '#38BDF8',
  primarySoft: 'rgba(56, 189, 248, 0.16)',
  primaryTextOnColor: '#082F49',
  accent: '#2DD4BF',
  accentSoft: 'rgba(45, 212, 191, 0.16)',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#22304A',
  borderStrong: '#334668',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.16)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.16)',
  success: '#34D399',
  successSoft: 'rgba(52, 211, 153, 0.16)',
  shadowColor: '#000000',
  overlay: 'rgba(2, 6, 23, 0.72)',
};
