// NONE: notícia informativa (obras, prevenção, campanhas), sem relação com um evento de risco
export type RiskLevel = "NONE" | "ATTENTION" | "ALERT" | "EMERGENCY";

export interface CivilDefenseNotice {
  id: number;
  title: string;
  excerpt: string;
  content: string;
  link: string;
  riskLevel: RiskLevel;
  publishedAt: string;
  thumbnailUrl: string | null;
}
