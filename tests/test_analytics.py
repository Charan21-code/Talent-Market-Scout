"""Unit tests for deterministic market analytics, salary normalization, and JD gap diff."""

from talent_scout.analytics import (
    canonicalize_skill,
    compute_analytics,
    confidence_for_count,
    extract_posting_deterministic,
    format_currency_value,
    format_indian_number,
    normalize_annual_salary,
)


def test_canonicalize_skill_merges_variants():
    assert canonicalize_skill("Postgres") == "PostgreSQL"
    assert canonicalize_skill("postgresql") == "PostgreSQL"
    assert canonicalize_skill("k8s") == "Kubernetes"
    assert canonicalize_skill("PowerBI") == "Power BI"


def test_normalize_annual_salary_periods():
    assert normalize_annual_salary(50.0, "hourly") == 104000.0
    assert normalize_annual_salary(5000.0, "monthly") == 60000.0
    assert normalize_annual_salary(120000.0, "annual") == 120000.0
    # Heuristic for small hourly number without period
    assert normalize_annual_salary(60.0, None) == 124800.0
    assert normalize_annual_salary(None, "annual") is None
    assert normalize_annual_salary(0.0, "annual") is None


def test_confidence_thresholds():
    assert confidence_for_count(25) == "High"
    assert confidence_for_count(15) == "Medium"
    assert confidence_for_count(10) == "Medium"
    assert confidence_for_count(9) == "Low"


def test_compute_analytics_dedupes_skills_per_posting_and_computes_iqr():
    postings = [
        {
            "id": "1",
            "title": "Data Analyst",
            "company": "Acme",
            "location": "Bangalore",
            "salary_min": 800000,
            "salary_max": 1200000,
            "salary_is_predicted": False,
            "salary_period": "annual",
            "created": "2026-12-10T10:00:00Z",
            "url": "https://example.com/1",
        },
        {
            "id": "2",
            "title": "Senior Data Analyst",
            "company": "Beta",
            "location": "Bangalore",
            "salary_min": 1200000,
            "salary_max": 1600000,
            "salary_is_predicted": False,
            "salary_period": "annual",
            "created": "2026-12-11T10:00:00Z",
            "url": "https://example.com/2",
        },
        {
            "id": "3",
            "title": "Data Analyst",
            "company": "Gamma",
            "location": "Bangalore",
            "salary_min": 900000,
            "salary_max": 1100000,
            "salary_is_predicted": True,  # Predicted-only should be excluded
            "salary_period": "annual",
            "created": "2026-10-01T10:00:00Z",
            "url": "https://example.com/3",
        },
    ]
    extracted = [
        {"posting_id": "1", "skills": ["SQL", "Postgres", "PostgreSQL", "Python"]},
        {"posting_id": "2", "skills": ["SQL", "Tableau"]},
        {"posting_id": "3", "skills": ["sql", "PowerBI"]},
    ]

    summary = compute_analytics(
        postings,
        extracted,
        target_currency="INR",
        draft_jd="We need SQL and Python skills.",
    )

    assert summary["total_postings"] == 3
    comp = summary["compensation"]
    assert comp["disclosed_count"] == 2
    assert comp["disclosure_rate_pct"] == 66.7
    # Midpoints: 1,000,000 and 1,400,000 -> median 1,200,000
    assert comp["median"] == 1200000.0

    skill_counts = {s["skill"]: s["count"] for s in summary["top_skills"]}
    assert skill_counts["SQL"] == 3
    assert skill_counts["PostgreSQL"] == 1  # Deduped within posting 1

    assert summary["jd_gap"]["matched_skills"] == ["SQL", "Python"]
    assert "PostgreSQL" in summary["jd_gap"]["missing_top_skills"]


def test_inr_indian_number_and_lakhs_formatting():
    assert format_indian_number(1475000) == "14,75,000"
    assert format_indian_number(95000) == "95,000"
    assert format_currency_value(1475000, "INR") == "₹14.75 Lakhs (₹14,75,000)"
    assert format_currency_value(100000, "USD") == "USD 100,000"


def test_deterministic_extraction_avoids_rd_false_positive_and_extracts_hardware_skills():
    ext = extract_posting_deterministic(
        {
            "id": "hw-1",
            "title": "Senior Hardware Engineer",
            "description": "Join our R&D team to design PCB layouts, FPGA/ASIC RTL in Verilog, and Embedded C firmware. Ready to go!",
        }
    )
    assert "R" not in ext["skills"]
    assert "Go" not in ext["skills"]
    for expected in ("Verilog", "FPGA", "ASIC", "RTL", "PCB Design", "Embedded C", "Firmware"):
        assert expected in ext["skills"]

    # Role-tailored extra_skills work for non-tech domains too (e.g., Nursing)
    nurse_ext = extract_posting_deterministic(
        {"id": "rn-1", "title": "ICU Nurse", "description": "Must hold BLS, ACLS, and EMR experience."},
        extra_skills=["ICU", "BLS", "ACLS", "EMR", "R"],
    )
    assert {"ICU", "BLS", "ACLS", "EMR"}.issubset(set(nurse_ext["skills"]))
    assert "R" not in nurse_ext["skills"]

    # Title seniority beats description seniority; 'hybrid cloud' is not Hybrid work mode; monthly INR -> annual
    edge_ext = extract_posting_deterministic(
        {
            "id": "edge-1",
            "title": "Junior Cloud Engineer",
            "description": "Report to Lead Architect on hybrid cloud Terraform systems. Pay ₹40,000 - ₹60,000 per month.",
        },
        extra_skills=["Communication", "Design", "Terraform"],
    )
    assert edge_ext["seniority"] == "Entry"
    assert edge_ext["work_mode"] == "Unknown"
    assert edge_ext["salary_min_annual"] == 480000.0
    assert edge_ext["salary_max_annual"] == 720000.0
    assert "Terraform" in edge_ext["skills"]
    assert "Communication" not in edge_ext["skills"]
