#!/usr/bin/env python3
"""Convert mart product EN fields → Hindi (glossary + keep brands/sizes)."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "products-en.jsonl"
OUT = ROOT / "products-hi.jsonl"
SQL_DIR = ROOT / "hi-sql-batches"
SQL_DIR.mkdir(exist_ok=True)

CATEGORY = {
    "Food & Grocery": "खाना और किराना",
    "General": "सामान्य",
    "Personal Care": "पर्सनल केयर",
    "Home Care": "होम केयर",
    "Household & Kitchen": "घरेलू और रसोई",
    "Apparel & Footwear": "कपड़े और जूते",
}

SUBCATEGORY = {
    "Miscellaneous": "विविध",
    "Spices & Masala": "मसाले",
    "Pooja & Agarbatti": "पूजा और अगरबत्ती",
    "Snacks & Namkeen": "स्नैक्स और नमकीन",
    "Biscuits & Bakery": "बिस्किट और बेकरी",
    "Beverages": "पेय पदार्थ",
    "Staples & Grains": "अनाज और स्टेपल",
    "Sweets & Chocolates": "मिठाई और चॉकलेट",
    "Skin Care & Cosmetics": "स्किन केयर और कॉस्मेटिक",
    "Bath & Body": "बाथ और बॉडी",
    "Utensils & Cookware": "बर्तन और कुकवेयर",
    "Hair Care": "हेयर केयर",
    "Dry Fruits & Nuts": "ड्राई फ्रूट्स और नट्स",
    "Innerwear & Hosiery": "इनरवेयर",
    "Dairy & Frozen": "डेयरी और फ्रोजन",
    "Edible Oils & Ghee": "खाने का तेल और घी",
    "Oral Care": "ओरल केयर",
    "Laundry": "लॉन्ड्री",
    "OTC & First Aid": "दवा और प्राथमिक उपचार",
    "Plastic & Storage": "प्लास्टिक और स्टोरेज",
    "Feminine Care": "महिला केयर",
    "Baby Care": "बेबी केयर",
    "Ready Food & Noodles": "रेडी फूड और नूडल्स",
    "Fragrance & Deo": "परफ्यूम और डियो",
    "Cleaning Tools": "सफाई के औजार",
    "Festive & Occasions": "त्योहार और अवसर",
    "Sauces & Pickles": "सॉस और अचार",
    "Floor & Toilet Clean": "फ्लोर और टॉयलेट क्लीनर",
    "Men's Grooming": "पुरुष ग्रूमिंग",
    "Apparel Others": "अन्य कपड़े",
    "Pet Care": "पेट केयर",
    "Dishwash & Kitchen Clean": "डिशवॉश और किचन क्लीन",
    "Footwear": "जूते",
    "Baby & Health Food": "बेबी और हेल्थ फूड",
    "Stationery": "स्टेशनरी",
    "Pest Control": "कीट नियंत्रण",
    "Electrical & Batteries": "इलेक्ट्रिकल और बैटरी",
    "Air Care & Fresheners": "एयर केयर और फ्रेशनर",
    "Hardware & Misc Tools": "हार्डवेयर और औजार",
    "Toys & Kids": "खिलौने और बच्चे",
}

UNIT = {
    "PCS": "पीस",
    "KG": "किलो",
    "LTR": "लीटर",
    "G": "ग्राम",
    "ML": "मिली",
    "GM": "ग्राम",
    "L": "लीटर",
}

# Longer phrases first.
NAME_PHRASES: list[tuple[str, str]] = [
    ("Tooth Paste", "टूथपेस्ट"),
    ("Toothpaste", "टूथपेस्ट"),
    ("Tooth Brush", "टूथब्रश"),
    ("Toothbrush", "टूथब्रश"),
    ("Face Wash", "फेस वॉश"),
    ("Hand Wash", "हैंड वॉश"),
    ("Body Lotion", "बॉडी लोशन"),
    ("Body Wash", "बॉडी वॉश"),
    ("Hair Oil", "हेयर तेल"),
    ("Hair Color", "हेयर कलर"),
    ("Hair Colour", "हेयर कलर"),
    ("Mustard Oil", "सरसों का तेल"),
    ("Sunflower Oil", "सूरजमुखी तेल"),
    ("Coconut Oil", "नारियल तेल"),
    ("Olive Oil", "ऑलिव तेल"),
    ("Groundnut Oil", "मूंगफली तेल"),
    ("Soyabean Oil", "सोयाबीन तेल"),
    ("Refined Oil", "रिफाइंड तेल"),
    ("Whole Wheat", "साबुत गेहूं"),
    ("Floor Cleaner", "फ्लोर क्लीनर"),
    ("Toilet Cleaner", "टॉयलेट क्लीनर"),
    ("Dishwash", "डिशवॉश"),
    ("Dish Wash", "डिशवॉश"),
    ("Washing Powder", "वॉशिंग पाउडर"),
    ("Detergent Powder", "डिटर्जेंट पाउडर"),
    ("Detergent Cake", "डिटर्जेंट केक"),
    ("Agarbatti", "अगरबत्ती"),
    ("Incense", "अगरबत्ती"),
    ("Namkeen", "नमकीन"),
    ("Bhujia", "भुजिया"),
    ("Mixture", "मिक्स्चर"),
    ("Chocolate", "चॉकलेट"),
    ("Biscuits", "बिस्किट"),
    ("Biscuit", "बिस्किट"),
    ("Cookies", "कुकीज"),
    ("Cookie", "कुकी"),
    ("Noodles", "नूडल्स"),
    ("Instant", "इंस्टेंट"),
    ("Sanitizer", "सैनिटाइजर"),
    ("Deodorant", "डियोडोरेंट"),
    ("Perfume", "परफ्यूम"),
    ("Shampoo", "शैंपू"),
    ("Conditioner", "कंडिशनर"),
    ("Detergent", "डिटर्जेंट"),
    ("Basmati", "बासमती"),
    ("Turmeric", "हल्दी"),
    ("Coriander", "धनिया"),
    ("Cumin", "जीरा"),
    ("Fenugreek", "मेथी"),
    ("Cardamom", "इलायची"),
    ("Cinnamon", "दालचीनी"),
    ("Clove", "लौंग"),
    ("Pepper", "काली मिर्च"),
    ("Chilli", "मिर्च"),
    ("Chili", "मिर्च"),
    ("Garlic", "लहसुन"),
    ("Ginger", "अदरक"),
    ("Onion", "प्याज"),
    ("Potato", "आलू"),
    ("Tomato", "टमाटर"),
    ("Pickle", "अचार"),
    ("Sauce", "सॉस"),
    ("Ketchup", "केचप"),
    ("Honey", "शहद"),
    ("Butter", "मक्खन"),
    ("Cheese", "चीज"),
    ("Paneer", "पनीर"),
    ("Curd", "दही"),
    ("Yogurt", "दही"),
    ("Sugar", "चीनी"),
    ("Jaggery", "गुड़"),
    ("Flour", "आटा"),
    ("Atta", "आटा"),
    ("Maida", "मैदा"),
    ("Sooji", "सूजी"),
    ("Rava", "रवा"),
    ("Dal", "दाल"),
    ("Pulse", "दाल"),
    ("Rice", "चावल"),
    ("Milk", "दूध"),
    ("Bread", "ब्रेड"),
    ("Juice", "जूस"),
    ("Water", "पानी"),
    ("Coffee", "कॉफी"),
    ("Salt", "नमक"),
    ("Soap", "साबुन"),
    ("Cream", "क्रीम"),
    ("Powder", "पाउडर"),
    ("Paste", "पेस्ट"),
    ("Pasta", "पास्ता"),
    ("Ghee", "घी"),
    ("Oil", "तेल"),
    ("Tea", "चाय"),
    ("Masala", "मसाला"),
    ("Spices", "मसाले"),
    ("Spice", "मसाला"),
    ("Diaper", "डायपर"),
    ("Napkin", "नैपकिन"),
    ("Tissue", "टिशू"),
    ("Razor", "रेजर"),
    ("Blade", "ब्लेड"),
    ("Socks", "मोजे"),
    ("Shoes", "जूते"),
    ("Slipper", "चप्पल"),
    ("Sandals", "सैंडल"),
    ("Shirt", "शर्ट"),
    ("Pants", "पैंट"),
    ("Innerwear", "इनरवेयर"),
    ("Vest", "बनियान"),
    ("Briefs", "ब्रीफ"),
    ("Refill", "रिफिल"),
    ("Bottle", "बोतल"),
    ("Pouch", "पाउच"),
    ("Pack", "पैक"),
    ("Bag", "बैग"),
    ("Loose", "लूज"),
    ("Fresh", "फ्रेश"),
    ("Organic", "ऑर्गेनिक"),
    ("Premium", "प्रीमियम"),
    ("Classic", "क्लासिक"),
    ("Special", "स्पेशल"),
    ("Family", "फैमिली"),
    ("Baby", "बेबी"),
    ("Kids", "किड्स"),
    ("Men", "मेन"),
    ("Women", "वुमन"),
    ("Large", "लार्ज"),
    ("Small", "स्मॉल"),
    ("Medium", "मीडियम"),
]

BRAND = {
    "Patanjali": "पतंजलि",
    "Haldiram": "हल्दीराम",
    "Haldirams": "हल्दीराम",
    "Britannia": "ब्रिटानिया",
    "Catch": "कैच",
    "Bikano": "बिकानो",
    "Zed Black": "ज़ेड ब्लैक",
    "Parle": "पारले",
    "Goldiee": "गोल्डी",
    "Goldie": "गोल्डी",
    "Joy": "जॉय",
    "Vadilal": "वडीलाल",
    "Jockey": "जॉकी",
    "Nivea": "निविया",
    "Dettol": "डेटॉल",
    "Mata": "माता",
    "Himalaya": "हिमालय",
    "Himalaya Baby": "हिमालय बेबी",
    "Krishna": "कृष्णा",
    "Bingo": "बिंगो",
    "Godrej": "गोदरेज",
    "Tide": "टाइड",
    "Rakhi": "राखी",
    "Dove": "डव",
    "Ponds": "पॉन्ड्स",
    "Pond's": "पॉन्ड्स",
    "Tops": "टॉप्स",
    "Mayur": "मयूर",
    "Mangaldeep": "मंगलदीप",
    "Lays": "लेज़",
    "Lay's": "लेज़",
    "Lux": "लक्स",
    "Hersheys": "हर्षीज़",
    "Hershey's": "हर्षीज़",
    "Dabur": "डाबर",
    "Pampers": "पैंपर्स",
    "Hari": "हरि",
    "Garnier": "गार्नियर",
    "Dairy Milk": "डेयरी मिल्क",
    "Pedigree": "पेडिग्री",
    "Amul": "अमूल",
    "Cadbury": "कैडबरी",
    "Chings": "चिंग्स",
    "Ching's": "चिंग्स",
    "Mamaearth": "ममाअर्थ",
    "Real": "रियल",
    "Lotus": "लोटस",
    "Colgate": "कोलगेट",
    "Gillette": "जिलेट",
    "Gillette Guard": "जिलेट गार्ड",
    "Maggi": "मैगी",
    "MamyPoko": "मैमीपोको",
    "Scotch Brite": "स्कॉच ब्राइट",
    "MTR": "एमटीआर",
    "Surf Excel": "सर्फ एक्सेल",
    "Head & Shoulders": "हेड एंड शोल्डर्स",
    "Bikaji": "बिकाजी",
    "Sensodyne": "सेंसोडाइन",
    "Kurkure": "कुरकुरे",
    "Park Avenue": "पार्क एवेन्यू",
    "Ajinomoto": "अजिनोमोटो",
    "Fortune": "फॉर्च्यून",
    "India Gate": "इंडिया गेट",
    "Saffola": "सफोला",
    "Mother Dairy": "मदर डेयरी",
    "Nestle": "नेस्ले",
    "Nestlé": "नेस्ले",
    "Pepsi": "पेप्सी",
    "Coca Cola": "कोका कोला",
    "Coca-Cola": "कोका कोला",
    "Thums Up": "थम्स अप",
    "Sprite": "स्प्राइट",
    "Fanta": " फैंटा".strip(),
    "Lifebuoy": "लाइफबॉय",
    "Vim": "विम",
    "Harpic": "हारपिक",
    "Lizol": "लाइज़ोल",
    "Ariel": "एरियल",
    "Rin": "रिन",
    "Wheel": "व्हील",
    "Clinic Plus": "क्लिनिक प्लस",
    "Sunsilk": "सनसिल्क",
    "Pantene": "पैंटीन",
    "Horlicks": "हॉर्लिक्स",
    "Bournvita": "बॉर्नविटा",
    "Complan": "कॉम्प्लान",
    "MDH": "एमडीएच",
    "Everest": "एवरेस्ट",
    "Tata": "टाटा",
    "Tata Salt": "टाटा नमक",
    "Tata Tea": "टाटा चाय",
    "Red Label": "रेड लेबल",
    "Taj Mahal": "ताज महल",
    "Brooke Bond": "ब्रुक बॉन्ड",
    "Whisper": "व्हिस्पर",
    "Whisper Choice": "व्हिस्पर चॉइस",
    "Stayfree": "स्टेफ्री",
    "Savlon": "सैवलॉन",
    "Cremica": "क्रेमिका",
    "Suhana": "सुहाना",
    "Pushp": "पुष्प",
    "Streax": "स्ट्रीक्स",
    "Denver": "डेनवर",
    "Wonder": "वंडर",
    "Crax": "क्रैक्स",
    "Gala": "गाला",
    "Vip": "वीआईपी",
    "XYXX": "एक्सवाईएक्सएक्स",
    "Dixcy Scott": "डिक्सी स्कॉट",
    "Bregano": "ब्रेगानो",
    "Winkies": "विंकीज",
    "Belwal": "बेलवाल",
    "Babaji": "बाबाजी",
    "Holi": "होली",
    "Light": "लाइट",
    "Trend": "ट्रेंड",
    "Mama": "ममा",
    "Shree": "श्री",
    "Natures": "नेचर्स",
    "Wah": "वाह",
    "Disposable": "डिस्पोजेबल",
}


def sql_escape(value: str | None) -> str:
    if value is None:
        return "NULL"
    return "'" + value.replace("'", "''") + "'"


def translate_name(name: str) -> str:
    out = name
    for en, hi in NAME_PHRASES:
        if en in out:
            out = out.replace(en, hi)
        # case-insensitive for title words
        pattern = re.compile(re.escape(en), re.IGNORECASE)
        out = pattern.sub(hi, out)
    out = re.sub(r"\s+", " ", out).strip()
    return out or name


def convert_row(r: dict) -> dict:
    brand = (r.get("brand") or "").strip()
    company = (r.get("company") or "").strip()
    category = (r.get("category") or "").strip()
    sub = (r.get("subCategory") or "").strip()
    unit = (r.get("unit") or "PCS").strip() or "PCS"
    size = (r.get("size") or "").strip()
    color = (r.get("color") or "").strip()
    desc = (r.get("description") or "").strip()
    name = r.get("name") or ""

    brand_hi = BRAND.get(brand) if brand else None
    company_hi = BRAND.get(company) if company else None
    desc_hi = None
    if desc and not desc.lower().startswith("legacy item_id"):
        desc_hi = translate_name(desc)

    return {
        "id": r["id"],
        "nameHi": translate_name(name),
        "descriptionHi": desc_hi,
        "categoryHi": CATEGORY.get(category),
        "brandHi": brand_hi,
        "subCategoryHi": SUBCATEGORY.get(sub),
        "companyHi": company_hi,
        "unitHi": UNIT.get(unit.upper(), unit),
        "sizeHi": size or None,  # sizes like 20kg stay as-is
        "colorHi": color or None,
    }


def main() -> None:
    rows_hi: list[dict] = []
    with SRC.open(encoding="utf-8") as f:
        for line in f:
            rows_hi.append(convert_row(json.loads(line)))

    with OUT.open("w", encoding="utf-8") as f:
        for r in rows_hi:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    # SQL batches of 150 updates using FROM VALUES
    batch_size = 150
    batch_files: list[Path] = []
    for i in range(0, len(rows_hi), batch_size):
        chunk = rows_hi[i : i + batch_size]
        values = []
        for r in chunk:
            values.append(
                "("
                + ",".join(
                    [
                        sql_escape(r["id"]) + "::uuid",
                        sql_escape(r["nameHi"]),
                        sql_escape(r["descriptionHi"]),
                        sql_escape(r["categoryHi"]),
                        sql_escape(r["brandHi"]),
                        sql_escape(r["subCategoryHi"]),
                        sql_escape(r["companyHi"]),
                        sql_escape(r["unitHi"]),
                        sql_escape(r["sizeHi"]),
                        sql_escape(r["colorHi"]),
                    ]
                )
                + ")"
            )
        sql = (
            "UPDATE products AS p SET\n"
            '  "nameHi" = v.name_hi,\n'
            '  "descriptionHi" = v.description_hi,\n'
            '  "categoryHi" = v.category_hi,\n'
            '  "brandHi" = v.brand_hi,\n'
            '  "subCategoryHi" = v.sub_category_hi,\n'
            '  "companyHi" = v.company_hi,\n'
            '  "unitHi" = v.unit_hi,\n'
            '  "sizeHi" = v.size_hi,\n'
            '  "colorHi" = v.color_hi,\n'
            '  "localeTranslatedAt" = NOW(),\n'
            '  "updatedAt" = NOW()\n'
            "FROM (VALUES\n  "
            + ",\n  ".join(values)
            + '\n) AS v(id, name_hi, description_hi, category_hi, brand_hi, sub_category_hi, company_hi, unit_hi, size_hi, color_hi)\n'
            "WHERE p.id = v.id;"
        )
        path = SQL_DIR / f"batch_{i // batch_size:04d}.sql"
        path.write_text(sql, encoding="utf-8")
        batch_files.append(path)

    print(f"converted={len(rows_hi)} out={OUT} batches={len(batch_files)} dir={SQL_DIR}")
    # samples
    for r in rows_hi[:5]:
        print(json.dumps(r, ensure_ascii=False))


if __name__ == "__main__":
    main()
