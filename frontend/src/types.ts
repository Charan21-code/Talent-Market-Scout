export interface AgentConfig {
  providers: string[]
  default_models: Record<string, string>
  env_provider: string
  env_model: string
  jobs_providers: string[]
  env_jobs_provider: string
}

export interface NodeEvent {
  node: string
  elapsed_ms: number
  trace: string[]
  errors: string[]
  postings_count?: number | null
}

export interface InterruptPayload {
  type: 'clarification' | 'plan_review' | string
  questions?: string[]
  current_role?: string
  current_location?: string
  seniority?: string
  search_plan?: {
    title_variants?: string[]
    location?: string
    country_code?: string
    date_days?: number
    target_count?: number
  }
}

export interface SkillMetric {
  skill: string
  count: number
  pct: number
  confidence: 'High' | 'Medium' | 'Low'
  evidence_ids: string[]
}

export interface AnalyticsSummary {
  total_postings: number
  recent_7d_count: number
  recent_30d_count: number
  top_employers: { company: string; count: number; evidence_ids?: string[] }[]
  top_titles: { title: string; count: number; evidence_ids?: string[] }[]
  compensation: {
    disclosed_count: number
    disclosure_rate_pct: number
    currency: string
    period: string
    median: number | null
    p25: number | null
    p75: number | null
    min: number | null
    max: number | null
    median_formatted?: string | null
    p25_formatted?: string | null
    p75_formatted?: string | null
    evidence_ids: string[]
  }
  top_skills: SkillMetric[]
  seniority_breakdown: Record<string, number>
  work_mode_breakdown: Record<string, number>
  jd_gap?: {
    matched_skills: string[]
    missing_top_skills: string[]
  } | null
  posting_lookup: Record<
    string,
    { title?: string; company?: string; location?: string; url?: string }
  >
}

export interface MarketBrief {
  summary: string
  insights: {
    finding: string
    confidence: 'High' | 'Medium' | 'Low'
    posting_count: number
    evidence_ids: string[]
  }[]
  recommendations: {
    suggested_title: string
    salary_band: string
    top_skills: string[]
  }
  campaign_strategy: {
    pay_transparency_note: string
    title_optimization: string
    ad_posture: string
    jd_gap_summary?: string | null
  }
  hiring_outlook: {
    rating: 'Favourable' | 'Competitive' | 'Hard to fill'
    reason: string
  }
  run_notes: {
    questions_asked: string[]
    answers_given: Record<string, string>
    postings_analysed: number
    retries_used: number
    assumptions: string[]
  }
}

export interface RecentRunSummary {
  thread_id: string
  role: string
  location: string
  currency: string
  postings_count: number
  rating: string
  created_at: string
}

export interface CompletePayload {
  thread_id: string
  total_ms: number
  role: string
  location: string
  currency: string
  brief_json: MarketBrief
  brief_markdown: string
  analytics_summary: AnalyticsSummary
  execution_trace: string[]
  errors: string[]
}
