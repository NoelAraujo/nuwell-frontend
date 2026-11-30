declare module 'hypher' {
  export interface LanguagePatterns {
    leftmin: number;
    rightmin: number;
    exceptions?: string;
    patterns: Record<number, string>;
  }

  export default class Hypher {
    constructor(language: LanguagePatterns);
    hyphenateText(text: string, minLength?: number): string;
  }
}

declare module 'hyphenation.pt' {
  const patterns: import('hypher').LanguagePatterns;
  export default patterns;
}

declare module 'hyphenation.en-us' {
  const patterns: import('hypher').LanguagePatterns;
  export default patterns;
}
