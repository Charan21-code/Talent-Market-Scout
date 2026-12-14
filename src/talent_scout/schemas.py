"""Pydantic v2 schemas for structured LLM outputs and the final Market Brief."""

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


class ClarificationCheck(BaseModel):
    """Structured assessment of whether a hiring request is clear enough to search."""

    is_clear: bool = Field(
        description=(
            "True ONLY if specific role/specialization, target city/region, AND target "
            "role level/seniority are all clear; False if any is missing or ambiguous."
        )
    )
    role: str = Field(default="", description="Extracted or inferred job role/title.")
    location: str = Field(default="", description="Extracted or inferred city/region/country.")

    @field_validator("role", "location", mode="before")
    @classmethod
    def _coerce_none_to_empty(cls, v: object) -> str:
        return "" if v is None else str(v)
    seniority: Optional[str] = Field(
        default=None,
        description="Target role level/seniority (e.g., Fresher/Entry, Mid-level, Senior, Lead/Staff).",
    )
    remote_preference: Optional[str] = Field(
        default=None, description="Optional work mode (remote, hybrid, onsite)."
    )
    currency: Optional[str] = Field(
        default=None, description="Optional ISO currency code if mentioned (e.g., USD, INR, GBP)."
    )
    questions: list[str] = Field(
        default_factory=list,
        description="1 to 3 targeted clarifying questions if is_clear is False; empty if True.",
    )
    title_variants: list[str] = Field(
        default_factory=list,
        description="When is_clear is True, provide 2 to 4 realistic job title variants to search.",
    )
    country_code: Optional[str] = Field(
        default=None,
        description="When is_clear is True, 2-letter ISO country code (e.g. 'us', 'in', 'gb', 'ca', 'au').",
    )
    expected_skills: list[str] = Field(
        default_factory=list,
        description="When is_clear is True, 12 to 20 canonical technical/domain skills relevant to this role.",
    )


class SearchPlan(BaseModel):
    """Structured job search plan generated before calling the Jobs API."""

    title_variants: list[str] = Field(
        min_length=1,
        max_length=5,
        description="1 to 4 realistic job title variants to query.",
    )
    location: str = Field(description="Target city, state, or region for the search.")
    country_code: str = Field(
        default="us",
        description="2-letter Adzuna country code (e.g., 'us', 'in', 'gb', 'ca', 'au', 'de').",
    )
    date_days: int = Field(
        default=30,
        ge=1,
        le=90,
        description="Lookback window in days for recent postings.",
    )
    target_count: int = Field(
        default=50,
        ge=10,
        le=250,
        description="Target number of postings to gather.",
    )
    rationale: str = Field(description="Brief explanation of the search strategy.")
    expected_skills: list[str] = Field(
        default_factory=list,
        description="12 to 20 canonical technical/domain skills relevant to this role.",
    )


class PostingExtraction(BaseModel):
    """Per-posting structured extraction produced by parallel batch LLM workers."""

    posting_id: str = Field(description="Exact ID of the posting being analysed.")
    skills: list[str] = Field(
        default_factory=list,
        description="Canonicalized technical/domain skills mentioned in this posting.",
    )
    seniority: Literal["Entry", "Mid", "Senior", "Lead/Staff", "Unknown"] = Field(
        default="Unknown",
        description="Inferred seniority level from title/description.",
    )
    work_mode: Literal["Remote", "Hybrid", "Onsite", "Unknown"] = Field(
        default="Unknown",
        description="Inferred work arrangement.",
    )
    salary_min_annual: Optional[float] = Field(
        default=None,
        description="Annualized minimum salary if mentioned in text and missing from API metadata.",
    )
    salary_max_annual: Optional[float] = Field(
        default=None,
        description="Annualized maximum salary if mentioned in text and missing from API metadata.",
    )
    salary_currency: Optional[str] = Field(
        default=None,
        description="Currency code for any salary extracted from text (e.g., USD, INR, GBP).",
    )


class BatchExtraction(BaseModel):
    """Container for a batch of posting extractions."""

    records: list[PostingExtraction] = Field(default_factory=list)


class EvidenceInsight(BaseModel):
    """Single market insight backed by confidence level and traceable posting counts."""

    finding: str = Field(description="Specific, data-backed market finding.")
    confidence: Literal["High", "Medium", "Low"] = Field(
        description="High (>=25 postings), Medium (10-24 postings), Low (<10 postings)."
    )
    posting_count: int = Field(
        ge=0,
        description="Exact number of postings supporting this finding.",
    )
    evidence_ids: list[str] = Field(
        default_factory=list,
        description="Sample posting IDs from the dataset that substantiate this insight.",
    )


class Recommendations(BaseModel):
    """Actionable hiring recommendations for the client."""

    suggested_title: str = Field(description="Recommended job title for maximum candidate reach.")
    salary_band: str = Field(description="Recommended competitive salary band with currency & period.")
    top_skills: list[str] = Field(
        description="Top 5-7 skills the job description should lead with."
    )


class CampaignStrategy(BaseModel):
    """Joveo-native programmatic job advertising & JD readiness guidance."""

    pay_transparency_note: str = Field(
        description="Advice on salary disclosure based on competitor disclosure rate."
    )
    title_optimization: str = Field(
        description="How the requested title compares to high-volume market titles."
    )
    ad_posture: str = Field(
        description="Recommended campaign bidding/targeting posture for this market."
    )
    jd_gap_summary: Optional[str] = Field(
        default=None,
        description="Gap analysis if the user supplied an existing draft job description.",
    )


class HiringOutlook(BaseModel):
    """Overall market difficulty assessment."""

    rating: Literal["Favourable", "Competitive", "Hard to fill"] = Field(
        description="Overall hiring outlook classification."
    )
    reason: str = Field(description="Concise one-line justification grounded in the data.")


class RunNotes(BaseModel):
    """Audit trail of the agent run."""

    questions_asked: list[str] = Field(default_factory=list)
    answers_given: dict[str, str] = Field(default_factory=dict)
    postings_analysed: int = Field(ge=0)
    retries_used: int = Field(ge=0, le=2)
    assumptions: list[str] = Field(default_factory=list)


class MarketBrief(BaseModel):
    """Final structured Talent Market Brief returned to the CSM / client."""

    summary: str = Field(description="2-3 sentence executive summary of the market.")
    insights: list[EvidenceInsight] = Field(min_length=1)
    recommendations: Recommendations
    campaign_strategy: CampaignStrategy
    hiring_outlook: HiringOutlook
    run_notes: RunNotes
