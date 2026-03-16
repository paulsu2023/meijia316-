export interface NailItem {
  id: string; // Unique ID for UI handling
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0-1000
  hand: 'left' | 'right' | 'unknown';
  finger: 'thumb' | 'index' | 'middle' | 'ring' | 'pinky' | string;
  description: string;
  croppedImage?: string; // Base64 of the specific nail cut from source
}

export interface NailAnalysis {
  detectedCount: number;
  handType: 'left' | 'right' | 'both' | 'unknown';
  nails: NailItem[];
  styleSummary: string;
}

export interface VerificationResult {
  score: number;
  reason: string;
}

export interface GeneratedImage {
  id: string;
  url: string;
  timestamp: number;
  prompt: string;
  resolution: string;
  verification?: VerificationResult;
  base64Data?: string; // Storing base64 for download/preview if needed
}

export interface ReplacementRequest {
  finger: string; // e.g. "left index"
  targetNailId: string; // ID from the *generated* image detection
  sourceImage: string; // Base64 of the source nail to apply
}

export interface ApiConfig {
  apiKey: string;
  apiFormat: 'gemini' | 'vertex';
  baseUrl?: string;
}

export interface AppState {
  step: 'config' | 'upload' | 'analyzing' | 'confirm' | 'generating' | 'result' | 'editing';
  apiConfig: ApiConfig;
  analysisModel: string;
  generationModel: string;
  aspectRatio: string;
  productImages: File[];
  modelImage: File | null;
  userPrompt: string;
  resolution: '1K' | '2K' | '4K';
  analysisResult: NailAnalysis | null;
  modelAnalysisResult: NailAnalysis | null; // New: Stores detection of fingers in the model image
  currentResult: GeneratedImage | null;
  imageToEdit: GeneratedImage | null;
  history: GeneratedImage[];
  error: string | null;
}

export enum Resolution {
  R1K = '1K',
  R2K = '2K',
  R4K = '4K'
}
