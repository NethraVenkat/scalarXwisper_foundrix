"""Explanations built from the app's own model outputs, with no LLM and no outside API.

Replaces the Groq / Gemini / Claude explainers. Same interface
(explain_analysis, chat, clear_history), so callers are unchanged.
"""
from datetime import datetime
from typing import Dict, List, Optional


NAMES = {"C": "carbon", "Si": "silicon", "Mn": "manganese", "P": "phosphorus", "S": "sulphur", "Fe": "iron"}
ALLOYS = {"Si": "FeSi 75", "Mn": "FeMn", "C": "recarburiser"}


class LocalExplainer:
    """Explains anomaly and alloy results against the grade specification."""

    def __init__(self):
        try:
            from data.grade_specs import GradeSpecificationGenerator
        except ImportError:  # imported as app.copilot (tests)
            from ..data.grade_specs import GradeSpecificationGenerator
        self.specs = GradeSpecificationGenerator().grades
        self.last_context: Optional[Dict] = None

    def _ranges(self, grade: str) -> Dict[str, List[float]]:
        return (self.specs.get(str(grade).upper()) or {}).get("composition_ranges", {})

    def deviations(self, composition: Dict[str, float], grade: str) -> List[Dict]:
        rows = []
        for el, (lo, hi) in self._ranges(grade).items():
            if el == "Fe" or el not in composition:
                continue
            v = float(composition[el])
            if v < lo:
                rows.append({"element": el, "value": v, "min": lo, "max": hi, "direction": "low", "gap": round(lo - v, 3)})
            elif v > hi:
                rows.append({"element": el, "value": v, "min": lo, "max": hi, "direction": "high", "gap": round(v - hi, 3)})
        return rows

    def explain_analysis(self, composition: Dict[str, float], grade: str,
                         anomaly_result: Optional[Dict] = None, alloy_result: Optional[Dict] = None) -> Dict:
        anomaly_result = anomaly_result or {}
        alloy_result = alloy_result or {}
        severity = str(anomaly_result.get("severity") or "LOW").upper()
        score = float(anomaly_result.get("anomaly_score") or 0)
        devs = self.deviations(composition, grade)
        adds = {el: v for el, v in (alloy_result.get("recommended_additions") or {}).items() if float(v) > 0}

        lines = [f"The anomaly model scores this {grade} reading {score:.2f} ({severity})."]
        if devs:
            for d in devs:
                lines.append(f"{NAMES.get(d['element'], d['element']).capitalize()} is {d['value']}%, "
                             f"{'below the minimum' if d['direction'] == 'low' else 'above the maximum'} of "
                             f"{d['min'] if d['direction'] == 'low' else d['max']}% for {grade}.")
        else:
            lines.append(f"Every measured element is inside the {grade} range.")
        actions = []
        for el, pct in adds.items():
            alloy = ALLOYS.get(el)
            if alloy:
                actions.append(f"Raise {NAMES.get(el, el)} by about {float(pct):.2f}% with {alloy}.")
        high = [d for d in devs if d["direction"] == "high"]
        for d in high:
            actions.append(f"{NAMES.get(d['element'], d['element']).capitalize()} cannot be removed in an induction furnace: dilute with clean charge or downgrade.")
        if actions:
            lines.append("The alloy model suggests: " + " ".join(actions))
        lines.append("These are model estimates. Take a fresh sample after additions before tapping.")

        risk = "HIGH" if severity == "HIGH" or high else "MEDIUM" if severity == "MEDIUM" or devs else "LOW"
        context = {"composition": composition, "grade": grade, "deviations": devs,
                   "anomaly": {"score": score, "severity": severity}, "alloy_recommendations": adds}
        self.last_context = context
        return {
            "explanation": " ".join(lines),
            "summary": lines[1] if len(lines) > 1 else lines[0],
            "action_items": actions or ["No correction needed; confirm with a second sample."],
            "risk_level": risk,
            "confidence": float(alloy_result.get("confidence") or anomaly_result.get("confidence") or 0.5),
            "context": context,
            "timestamp": datetime.now().isoformat(),
        }

    def chat(self, user_message: str, include_context: bool = True) -> Dict:
        ctx = self.last_context if include_context else None
        if not ctx:
            text = ("This build answers from the app's own models, without a chat LLM. "
                    "Run an analysis first, then ask why.")
        else:
            devs = ctx["deviations"]
            text = (" ".join(f"{NAMES.get(d['element'], d['element'])} is {d['direction']} ({d['value']}%)." for d in devs)
                    or f"The last {ctx['grade']} reading was inside the grade range.")
        return {"response": text, "conversation_id": "local"}

    def clear_history(self):
        self.last_context = None


_instance: Optional[LocalExplainer] = None


def get_local_explainer() -> LocalExplainer:
    global _instance
    if _instance is None:
        _instance = LocalExplainer()
    return _instance
