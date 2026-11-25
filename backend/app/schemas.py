from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Gender = Literal["female", "male"]
Face = Literal["round", "square_round", "long", "diamond", "oval", "heart"]
Texture = Literal["fine_soft", "normal", "coarse_hard"]
Service = Literal["cut_only", "perm", "color", "bleach_color", "perm_and_color"]
Tier = Literal["economy", "standard", "premium"]
TierFilter = Literal["economy", "standard", "premium", "any"]
Rating = Annotated[int, Field(ge=1, le=5)]
Level = Annotated[int, Field(ge=2, le=10)]
Price = Annotated[float, Field(ge=0, le=100000, allow_inf_nan=False)]
Name = Annotated[str, Field(min_length=1, max_length=100)]
Notes = Annotated[str, Field(max_length=4000)]
Privacy = Literal["ephemeral", "mosaic"]
Brand = Literal["SCHWARZKOPF", "LOREAL", "WELLA", "FIOLE", "WENYA"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Tags(Strict):
    gender: Gender
    age_group: Literal["18_25", "26_35", "36_45", "46_plus"]
    face_shape: Face
    skull_crown: Literal["low", "medium", "high"]
    cheekbone_jaw: Literal["wide_cheekbone", "wide_jaw", "short_chin", "balanced"]
    hair_volume: Literal["thin", "medium", "thick"]
    hair_texture: Texture
    natural_curl: Literal["straight", "slight_wave", "curly_frizzy"]
    scalp_oiliness: Literal["oily", "normal", "dry"]
    damage_level: Rating
    hair_length: Literal["short", "bob_clavicle", "medium_long", "long"]
    bangs_style: Literal["none", "eight_bangs", "air_bangs", "side_swept", "mens_texture"]
    service_type: Service
    color_tone: Literal["natural_black", "warm_brown", "cool_ash", "red_violet", "fashion_light"]
    daily_care_level: Rating
    natural_dry_score: Rating
    price_tier: Tier
    filter_authenticity: Literal["raw_verified", "light_retouch", "heavy_filter_rejected"]


class DiagnosisForm(Strict):
    privacy_mode: Privacy = "ephemeral"
    gender: Gender = "female"
    max_daily_care_level: Rating = 2
    price_tier: TierFilter = "any"
    customer_wish: Notes = ""
    face_shape_override: Face | None = None
    hair_texture_override: Texture | None = None
    customer_uid: Name | None = None


class FormulaRequest(Strict):
    customer_uid: Name | None = None
    brand_code: Brand
    service_type: Service
    current_base_level: Level
    target_level: Level
    target_color_name: Name
    is_multi_section: bool = False
    damage_level: Rating = 2
    grey_hair_ratio: int = Field(default=0, ge=0, le=100)
    has_black_dye_history: bool = False
    has_wax_history: bool = False
    bleach_count_last_year: int = Field(default=0, ge=0, le=100)
    allergy_history: Notes = ""
    requested_peroxide_vol: Literal[3, 6, 9, 12] = 6


class FormulaCalculation(FormulaRequest):
    extra_notes: Notes = ""
    enable_thinking: bool = True


class CaptureForm(Strict):
    customer_uid: Name | None = None
    customer_name: Name | None = None
    voice_text: Notes = ""
    stylist_name: Name = "主理发型师"
    save_to_profile: bool = True


class CustomerCreate(Strict):
    name: Name
    allergy_history: Notes = ""
    has_black_dye_history: bool = False


class Feedback(Strict):
    log_id: Name
    score: Rating
    comment: Notes = ""


class SampleForm(Strict):
    source_hint: Literal["web_sample", "school_pilot", "salon_real"] = "school_pilot"


class CaseApproval(Strict):
    title: Name
    summary: Notes
    stylist_notes: Notes
    tags_18d: Tags
    price_min: int = Field(ge=0, le=100000)
    price_max: int = Field(ge=0, le=100000)
    retouch_risk_score: float = Field(ge=0, le=1)
    source: Literal["ai_factory", "school_pilot"] = "ai_factory"
    preview_image_base64: str | None = Field(default=None, max_length=14_000_000)

    @model_validator(mode="after")
    def price_order(self):
        if self.price_min > self.price_max:
            raise ValueError("最高报价不能低于最低报价")
        return self


class StockAdd(Strict):
    item_id: Name
    add_tubes: int = Field(ge=1, le=100000)


class Restock(Strict):
    items: list[StockAdd] = Field(min_length=1, max_length=100)


class RetouchAudit(Strict):
    retouch_risk_score: float = Field(ge=0, le=1)
    audit_reasons: list[Name] = Field(min_length=1, max_length=8)


class FactoryResult(Strict):
    retouch_audit: RetouchAudit
    suggested_title: Name
    suggested_summary: Notes
    suggested_stylist_notes: Notes
    tags_18d: Tags


class CaptureItem(Strict):
    code: Name
    role: Name
    grams: float = Field(gt=0, le=10000)


class ParsedRecipe(Strict):
    brand_guess: Name
    service_type: Service
    items: list[CaptureItem] = Field(max_length=20)
    purpose_notes: Notes
    total_price_rmb: Price
