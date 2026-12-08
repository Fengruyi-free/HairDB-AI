export interface DiagnosisToFormulaHandoff {
  handoffId: number;
  planTitle: string;
  serviceType: 'color' | 'bleach_color' | 'perm' | 'perm_and_color';
  targetColorName: string;
  targetLevel: number;
  damageLevel: number;
  priceRangeText: string;
  customerUid: string;
  extraNotes: string;
}

export interface FormulaToCaptureHandoff {
  handoffId: number;
  customerUid: string;
  customerName: string;
  brandName: string;
  planTitle: string;
  synthesizedVoiceText: string;
}
