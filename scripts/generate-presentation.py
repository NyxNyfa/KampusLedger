import os
from lxml import etree
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR

# Editorial Calm Brand Palette (KampusLedger)
C_BG = RGBColor(0xF7, 0xF9, 0xFB)        # #F7F9FB Calm off-white ground
C_SURFACE = RGBColor(0xFF, 0xFF, 0xFF)   # #FFFFFF Clean card surface
C_SURFACE2 = RGBColor(0xEE, 0xF5, 0xF9)  # #EEF5F9 Soft ice tint
C_NAVY = RGBColor(0x1B, 0x36, 0x5D)      # #1B365D Deep navy ink
C_OCEAN = RGBColor(0x00, 0x5A, 0x9C)     # #005A9C Primary accent
C_SKY = RGBColor(0x60, 0xC1, 0xE5)       # #60C1E5 Calm cyan indicator
C_MIST = RGBColor(0xA0, 0xE0, 0xEF)      # #A0E0EF Soft mist track
C_MUTED = RGBColor(0x52, 0x6A, 0x85)     # #526A85 Muted slate text
C_LINE = RGBColor(0xD5, 0xE0, 0xEA)      # Hairline divider
C_OK = RGBColor(0x1B, 0x6B, 0x53)        # Calm emerald
C_WARN = RGBColor(0x8A, 0x56, 0x12)      # Calm amber
C_DANGER = RGBColor(0xA3, 0x33, 0x2D)    # Calm crimson

FONT_SANS = "Segoe UI"
FONT_SERIF = "Georgia"
FONT_MONO = "Consolas"

SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)
TOTAL_SLIDES = 9

LOGO_BLUE = os.path.abspath("public/brand/logo-icon-filled.jpg")
LOGO_LIGHT = os.path.abspath("public/brand/logo-icon-light.png")
OUTPUT_PATH = os.path.abspath("KampusLedger_Presentation.pptx")


def add_morph_transition(slide, duration_ms=700):
    """Inject native PowerPoint Morph transition (p159:morph) into slide XML."""
    sld = slide._element
    mc_ns = "http://schemas.openxmlformats.org/markup-compatibility/2006"
    p_ns = "http://schemas.openxmlformats.org/presentationml/2006/main"
    p14_ns = "http://schemas.microsoft.com/office/powerpoint/2010/main"
    p159_ns = "http://schemas.microsoft.com/office/powerpoint/2015/09/main"

    for tag in [f"{{{p_ns}}}transition", f"{{{mc_ns}}}AlternateContent"]:
        existing = sld.find(tag)
        if existing is not None:
            sld.remove(existing)

    alt = etree.Element(f"{{{mc_ns}}}AlternateContent", nsmap={"mc": mc_ns})
    choice = etree.SubElement(
        alt,
        f"{{{mc_ns}}}Choice",
        attrib={"Requires": "p159"},
        nsmap={"p159": p159_ns, "p14": p14_ns},
    )
    trans = etree.SubElement(
        choice,
        f"{{{p_ns}}}transition",
        attrib={"spd": "med", f"{{{p14_ns}}}dur": str(duration_ms)},
    )
    etree.SubElement(trans, f"{{{p159_ns}}}morph", attrib={"option": "byObject"})

    fallback = etree.SubElement(alt, f"{{{mc_ns}}}Fallback")
    fb_trans = etree.SubElement(fallback, f"{{{p_ns}}}transition", attrib={"spd": "med"})
    etree.SubElement(fb_trans, f"{{{p_ns}}}fade")

    clr_map = sld.find(f"{{{p_ns}}}clrMapOvr")
    if clr_map is not None:
        idx = list(sld).index(clr_map) + 1
        sld.insert(idx, alt)
    else:
        sld.append(alt)


def set_slide_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, name, x, y, w, h, fill_color=None, line_color=None, line_pt=1.0, rounded=False):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, x, y, w, h)
    shp.name = name
    if rounded and len(shp.adjustments) > 0:
        shp.adjustments[0] = 0.04
    if fill_color is not None:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill_color
    else:
        shp.fill.background()
    if line_color is not None:
        shp.line.color.rgb = line_color
        shp.line.width = Pt(line_pt)
    else:
        shp.line.fill.background()
    return shp


def add_text(
    slide,
    name,
    x,
    y,
    w,
    h,
    text,
    font_name=FONT_SANS,
    size=13.5,
    color=C_NAVY,
    bold=False,
    italic=False,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    line_spacing=1.25,
):
    tb = slide.shapes.add_textbox(x, y, w, h)
    tb.name = name
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(0.02)
    tf.margin_right = Inches(0.02)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    run = p.add_run()
    run.text = text
    run.font.name = font_name
    run.font.size = Pt(size)
    run.font.color.rgb = color
    run.font.bold = bold
    run.font.italic = italic
    return tb


def add_editorial_title(slide, name, x, y, w, h, main_text, italic_accent, size=30, dark=False):
    tb = slide.shapes.add_textbox(x, y, w, h)
    tb.name = name
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    p = tf.paragraphs[0]
    p.line_spacing = 1.15

    r1 = p.add_run()
    r1.text = main_text
    r1.font.name = FONT_SANS
    r1.font.size = Pt(size)
    r1.font.bold = True
    r1.font.color.rgb = C_SURFACE if dark else C_NAVY

    if italic_accent:
        r2 = p.add_run()
        r2.text = italic_accent
        r2.font.name = FONT_SERIF
        r2.font.size = Pt(size)
        r2.font.italic = True
        r2.font.bold = False
        r2.font.color.rgb = C_SKY if dark else C_OCEAN
    return tb


def add_chrome(slide, slide_num, section_label, dark=False):
    """Consistent morphing top progress bar, logo mark, and hairline header."""
    track_color = RGBColor(0x28, 0x45, 0x6E) if dark else C_MIST
    add_rect(slide, "!!progress-track", Inches(0), Inches(0), SLIDE_W, Inches(0.07), fill_color=track_color)
    add_rect(slide, "!!progress-fill", Inches(0), Inches(0), SLIDE_W * (slide_num / TOTAL_SLIDES), Inches(0.07), fill_color=C_SKY)

    logo_file = LOGO_LIGHT if dark else LOGO_BLUE
    if os.path.exists(logo_file):
        pic = slide.shapes.add_picture(logo_file, Inches(0.75), Inches(0.36), width=Inches(0.36), height=Inches(0.36))
        pic.name = "!!brand-icon"

    add_text(
        slide,
        "!!brand-wordmark",
        Inches(1.22),
        Inches(0.42),
        Inches(2.8),
        Inches(0.3),
        "KAMPUSLEDGER",
        font_name=FONT_MONO,
        size=10.5,
        color=C_SURFACE if dark else C_NAVY,
        bold=True,
    )

    add_text(
        slide,
        "!!section-tag",
        Inches(7.4),
        Inches(0.42),
        Inches(5.18),
        Inches(0.3),
        f"{section_label}   ·   {slide_num:02d} / {TOTAL_SLIDES:02d}",
        font_name=FONT_MONO,
        size=10,
        color=C_MIST if dark else C_MUTED,
        align=PP_ALIGN.RIGHT,
    )

    div_color = RGBColor(0x2E, 0x4C, 0x77) if dark else C_LINE
    add_rect(slide, "!!header-rule", Inches(0.75), Inches(0.9), Inches(11.833), Inches(0.015), fill_color=div_color)


def build_presentation():
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]

    # =========================================================================
    # SLIDE 1: COVER
    # =========================================================================
    s1 = prs.slides.add_slide(blank)
    set_slide_bg(s1, C_BG)

    add_rect(s1, "!!progress-track", Inches(0), Inches(0), SLIDE_W, Inches(0.07), fill_color=C_MIST)
    add_rect(s1, "!!progress-fill", Inches(0), Inches(0), SLIDE_W * (1 / TOTAL_SLIDES), Inches(0.07), fill_color=C_SKY)

    # Right Navy Anchor Panel
    add_rect(s1, "!!hero-panel", Inches(8.65), Inches(0.07), Inches(4.683), Inches(7.43), fill_color=C_NAVY)
    add_rect(s1, "!!accent-stripe", Inches(8.65), Inches(0.07), Inches(0.09), Inches(7.43), fill_color=C_SKY)

    if os.path.exists(LOGO_BLUE):
        p = s1.shapes.add_picture(LOGO_BLUE, Inches(0.85), Inches(1.1), width=Inches(0.76), height=Inches(0.76))
        p.name = "!!brand-icon"

    add_text(s1, "!!brand-wordmark", Inches(1.78), Inches(1.32), Inches(3.8), Inches(0.36), "KAMPUSLEDGER", font_name=FONT_MONO, size=13, color=C_OCEAN, bold=True)
    add_text(s1, "!!section-tag", Inches(0.85), Inches(2.2), Inches(6.8), Inches(0.3), "TRANSPARANSI ANGGARAN & KEASLIAN LPJ ORMAWA", font_name=FONT_MONO, size=10.5, color=C_MUTED)

    add_editorial_title(
        s1,
        "s1-title",
        Inches(0.85),
        Inches(2.6),
        Inches(7.2),
        Inches(1.85),
        "Pengelolaan LPJ kampus\nyang ",
        "jujur, mudah, & terbuka",
        size=40,
    )

    add_text(
        s1,
        "s1-sub",
        Inches(0.85),
        Inches(4.65),
        Inches(7.0),
        Inches(1.15),
        "Satu platform untuk mengajukan kegiatan, mencatat pencairan dana, memindai nota belanja otomatis dengan AI, dan mengunci keaslian dokumen LPJ secara permanen agar dapat diaudit seluruh warga kampus.",
        size=14.5,
        color=C_MUTED,
        line_spacing=1.4,
    )

    add_rect(s1, "!!header-rule", Inches(0.85), Inches(6.2), Inches(7.0), Inches(0.015), fill_color=C_LINE)
    add_text(s1, "s1-foot", Inches(0.85), Inches(6.4), Inches(7.0), Inches(0.38), "Solusi Transparansi Anggaran Kemahasiswaan  ·  Berbasis AI & Blockchain", font_name=FONT_MONO, size=10, color=C_NAVY)

    cover_cards = [
        ("TANPA RIBET", "Ormawa & Keuangan cukup login email biasa, tanpa urusan dompet kripto."),
        ("ANTI MANIPULASI", "Nota ganda terdeteksi otomatis & dokumen LPJ terkunci permanen."),
        ("TERBUKA PUBLIK", "Seluruh warga kampus dapat memeriksa jejak dana & bukti kegiatan."),
    ]
    for i, (k, d) in enumerate(cover_cards):
        cy = Inches(1.45 + i * 1.8)
        add_rect(s1, f"!!card-{i+1}", Inches(9.18), cy, Inches(3.65), Inches(1.45), fill_color=RGBColor(0x23, 0x42, 0x6E), rounded=True)
        add_text(s1, f"s1-ck-{i}", Inches(9.45), cy + Inches(0.22), Inches(3.15), Inches(0.32), k, font_name=FONT_MONO, size=12, color=C_SKY, bold=True)
        add_text(s1, f"s1-cd-{i}", Inches(9.45), cy + Inches(0.6), Inches(3.15), Inches(0.72), d, size=12, color=C_SURFACE, line_spacing=1.32)

    # =========================================================================
    # SLIDE 2: MASALAH — KONTEKS DI LAPANGAN
    # =========================================================================
    s2 = prs.slides.add_slide(blank)
    set_slide_bg(s2, C_BG)
    add_morph_transition(s2)
    add_chrome(s2, 2, "01 · MASALAH")

    add_editorial_title(
        s2,
        "s2-title",
        Inches(0.75),
        Inches(1.18),
        Inches(11.8),
        Inches(0.75),
        "Mengapa pelaporan dana ormawa masih ",
        "lambat & rawan sengketa?",
        size=30,
    )

    add_text(
        s2,
        "s2-lead",
        Inches(0.75),
        Inches(1.98),
        Inches(6.6),
        Inches(0.82),
        "Selama ini proposal, bukti transfer, tumpukan struk belanja, dan berkas LPJ dikelola secara terpisah sehingga menyulitkan pemeriksaan dan menurunkan kepercayaan saat evaluasi.",
        size=13.5,
        color=C_MUTED,
        line_spacing=1.38,
    )

    # Left: 3 spacious symptom cards
    symptoms = [
        ("01", "Pemeriksaan Nota Memakan Waktu", "Rekap struk belanja dan pencocokan anggaran masih dilakukan manual satu per satu."),
        ("02", "Dokumen Mudah Berubah Pasca-Sah", "Berkas PDF biasa tidak punya segel keaslian sehingga rawan diubah setelah disetujui."),
        ("03", "Publik Sulit Memantau Realisasi", "Mahasiswa umum tidak memiliki jendela terbuka untuk melihat penggunaan dana kegiatan."),
    ]
    for i, (num, title, desc) in enumerate(symptoms):
        sy = Inches(3.05 + i * 1.28)
        add_rect(s2, f"!!card-{i+1}", Inches(0.75), sy, Inches(6.65), Inches(1.08), fill_color=C_SURFACE, line_color=C_LINE, rounded=True)
        add_text(s2, f"s2-n-{i}", Inches(1.0), sy + Inches(0.32), Inches(0.5), Inches(0.4), num, font_name=FONT_MONO, size=14, color=C_OCEAN, bold=True)
        add_text(s2, f"s2-t-{i}", Inches(1.6), sy + Inches(0.18), Inches(5.55), Inches(0.34), title, size=14, color=C_NAVY, bold=True)
        add_text(s2, f"s2-d-{i}", Inches(1.6), sy + Inches(0.55), Inches(5.55), Inches(0.45), desc, size=11.5, color=C_MUTED, line_spacing=1.25)

    # Right: Morphing Navy Diagnostic Card
    add_rect(s2, "!!hero-panel", Inches(7.85), Inches(2.05), Inches(4.73), Inches(4.65), fill_color=C_NAVY, rounded=True)
    add_rect(s2, "!!accent-stripe", Inches(7.85), Inches(2.05), Inches(4.73), Inches(0.08), fill_color=C_SKY)
    add_text(s2, "s2-rt", Inches(8.22), Inches(2.4), Inches(4.0), Inches(0.32), "AKAR PERSOALAN", font_name=FONT_MONO, size=10.5, color=C_SKY, bold=True)
    add_text(
        s2,
        "s2-rb",
        Inches(8.22),
        Inches(2.88),
        Inches(4.0),
        Inches(3.55),
        "•  Tidak ada cara cepat memastikan LPJ yang dipresentasikan sama persis dengan versi resmi.\n\n"
        "•  Struk belanja yang sama bisa dipakai ulang pada dua kegiatan berbeda tanpa terdeteksi.\n\n"
        "•  Proses pengajuan, pencairan, dan laporan belum menyatu dalam satu jejak audit.",
        size=13,
        color=C_SURFACE,
        line_spacing=1.42,
    )

    # =========================================================================
    # SLIDE 3: 3 TANTANGAN UTAMA (3 Wide Airy Columns)
    # =========================================================================
    s3 = prs.slides.add_slide(blank)
    set_slide_bg(s3, C_BG)
    add_morph_transition(s3)
    add_chrome(s3, 3, "01 · TIGA TANTANGAN UTAMA")

    add_editorial_title(
        s3,
        "s3-title",
        Inches(0.75),
        Inches(1.18),
        Inches(11.8),
        Inches(0.75),
        "Tiga celah utama yang ingin ",
        "kami selesaikan secara tuntas",
        size=30,
    )

    problems = [
        (
            "MASALAH 01",
            "Nota Belanja Rawan Ganda",
            "Foto struk yang sama dapat diajukan kembali pada kegiatan lain atau berbeda nominalnya karena pemeriksaan lintas kegiatan masih manual.",
            "Risiko: Realisasi fiktif",
            C_DANGER,
        ),
        (
            "MASALAH 02",
            "LPJ & Bukti Nota Terpisah",
            "Laporan pertanggungjawaban sering terpisah dari foto nota aslinya, sehingga sulit membuktikan keutuhan dokumen saat diaudit.",
            "Risiko: Manipulasi dokumen",
            C_WARN,
        ),
        (
            "MASALAH 03",
            "Teknologi Terlalu Rumit",
            "Jika solusi keamanan digital memaksa mahasiswa paham kripto dan membayar biaya transaksi, sistem tidak akan dipakai di lapangan.",
            "Risiko: Gagal diadopsi",
            C_OCEAN,
        ),
    ]
    for i, (tag, title, body, risk, accent) in enumerate(problems):
        cx = Inches(0.75 + i * 4.05)
        add_rect(s3, f"!!card-{i+1}", cx, Inches(2.2), Inches(3.73), Inches(3.7), fill_color=C_SURFACE, line_color=C_LINE, rounded=True)
        add_rect(s3, f"s3-top-{i}", cx, Inches(2.2), Inches(3.73), Inches(0.08), fill_color=accent)
        add_text(s3, f"s3-tag-{i}", cx + Inches(0.28), Inches(2.5), Inches(3.15), Inches(0.28), tag, font_name=FONT_MONO, size=10, color=accent, bold=True)
        add_text(s3, f"s3-t-{i}", cx + Inches(0.28), Inches(2.88), Inches(3.15), Inches(0.55), title, size=16.5, color=C_NAVY, bold=True)
        add_text(s3, f"s3-b-{i}", cx + Inches(0.28), Inches(3.55), Inches(3.15), Inches(1.45), body, size=12.5, color=C_MUTED, line_spacing=1.38)
        add_rect(s3, f"s3-div-{i}", cx + Inches(0.28), Inches(5.18), Inches(3.15), Inches(0.012), fill_color=C_LINE)
        add_text(s3, f"s3-r-{i}", cx + Inches(0.28), Inches(5.32), Inches(3.15), Inches(0.35), risk, font_name=FONT_MONO, size=10.5, color=C_NAVY, bold=True)

    # Bottom takeaway strip
    add_rect(s3, "!!hero-panel", Inches(0.75), Inches(6.22), Inches(11.833), Inches(0.72), fill_color=C_SURFACE2, line_color=C_LINE, rounded=True)
    add_rect(s3, "!!accent-stripe", Inches(0.75), Inches(6.22), Inches(0.09), Inches(0.72), fill_color=C_OCEAN)
    add_text(
        s3,
        "s3-foot",
        Inches(1.08),
        Inches(6.39),
        Inches(11.2),
        Inches(0.38),
        "Inti Masalah: Kampus butuh sistem yang sangat mudah dipakai sehari-hari, namun dokumennya mustahil dipalsukan.",
        size=13,
        color=C_NAVY,
        bold=True,
    )

    # =========================================================================
    # SLIDE 4: SOLUSI — KAMPUSLEDGER
    # =========================================================================
    s4 = prs.slides.add_slide(blank)
    set_slide_bg(s4, C_BG)
    add_morph_transition(s4)
    add_chrome(s4, 4, "02 · SOLUSI")

    add_editorial_title(
        s4,
        "s4-title",
        Inches(0.75),
        Inches(1.18),
        Inches(11.8),
        Inches(0.75),
        "Solusi kami: ",
        "KampusLedger — Transparan, Otomatis, & Permanen",
        size=30,
    )

    # Value proposition banner
    add_rect(s4, "!!hero-panel", Inches(0.75), Inches(2.15), Inches(11.833), Inches(1.18), fill_color=C_NAVY, rounded=True)
    add_rect(s4, "!!accent-stripe", Inches(0.75), Inches(2.15), Inches(0.1), Inches(1.18), fill_color=C_SKY)
    add_text(
        s4,
        "s4-vp",
        Inches(1.1),
        Inches(2.38),
        Inches(11.1),
        Inches(0.75),
        "Kami menyatukan kemudahan aplikasi kampus, kecerdasan AI untuk membaca nota belanja, dan segel digital blockchain agar setiap rupiah dana kegiatan dapat dipertanggungjawabkan secara terbuka.",
        size=14.5,
        color=C_SURFACE,
        line_spacing=1.35,
    )

    solutions = [
        (
            "SOLUSI 01 · AI PEMINDAI NOTA",
            "Baca Otomatis & Anti Nota Ganda",
            "Cukup unggah foto struk belanja — AI langsung membaca nama toko, tanggal, dan nominal, serta menolak otomatis jika foto nota pernah dipakai di kegiatan lain.",
        ),
        (
            "SOLUSI 02 · BUNDEL LPJ OTOMATIS",
            "Satu Berkas Utuh Terkunci Permanen",
            "Saat Ormawa mengirim LPJ, sistem menggabungkan dokumen LPJ beserta rekap dan seluruh foto nota menjadi satu berkas resmi lalu mengunci segel keasliannya.",
        ),
        (
            "SOLUSI 03 · RAMAH PENGGUNA",
            "Tanpa Dompet Kripto & Gratis Biaya",
            "Ormawa dan Keuangan cukup masuk dengan email kampus biasa. Seluruh biaya pencatatan digital ditanggung sistem kampus sehingga mudah langsung dipakai.",
        ),
    ]
    for i, (tag, title, body) in enumerate(solutions):
        cx = Inches(0.75 + i * 4.05)
        add_rect(s4, f"!!card-{i+1}", cx, Inches(3.65), Inches(3.73), Inches(3.15), fill_color=C_SURFACE, line_color=C_LINE, rounded=True)
        add_text(s4, f"s4-tag-{i}", cx + Inches(0.28), Inches(3.92), Inches(3.15), Inches(0.28), tag, font_name=FONT_MONO, size=9.5, color=C_OCEAN, bold=True)
        add_text(s4, f"s4-t-{i}", cx + Inches(0.28), Inches(4.28), Inches(3.15), Inches(0.55), title, size=15.5, color=C_NAVY, bold=True)
        add_text(s4, f"s4-b-{i}", cx + Inches(0.28), Inches(4.95), Inches(3.15), Inches(1.65), body, size=12, color=C_MUTED, line_spacing=1.4)

    # =========================================================================
    # SLIDE 5: 5 PERAN TERPISAH (Clean 3 + 2 Spacious Grid, Zero Overlap!)
    # =========================================================================
    s5 = prs.slides.add_slide(blank)
    set_slide_bg(s5, C_BG)
    add_morph_transition(s5)
    add_chrome(s5, 5, "02 · TATA KELOLA 5 PERAN")

    add_editorial_title(
        s5,
        "s5-title",
        Inches(0.75),
        Inches(1.18),
        Inches(11.8),
        Inches(0.75),
        "Peran terpisah, ",
        "tanggung jawab jelas di setiap tahap",
        size=30,
    )

    # Top row: 3 cards (morphing from !!card-1..3)
    top_roles = [
        ("01 · ADMIN UNIVERSITAS", "Pengelola Akun Resmi", "Menerbitkan akun Ormawa & Biro Keuangan serta mendaftarkan otoritas resmi Kemahasiswaan."),
        ("02 · ORMAWA / UKM", "Pengusul & Pelaksana", "Mengajukan proposal kegiatan, memindai foto nota belanja dengan AI, dan mengirim bundel LPJ."),
        ("03 · BIRO KEUANGAN", "Pencair Dana Kegiatan", "Memeriksa kesesuaian batas anggaran dan mencatat transfer bank beserta bukti transfernya."),
    ]
    for i, (tag, title, body) in enumerate(top_roles):
        cx = Inches(0.75 + i * 4.05)
        add_rect(s5, f"!!card-{i+1}", cx, Inches(2.2), Inches(3.73), Inches(2.15), fill_color=C_SURFACE, line_color=C_LINE, rounded=True)
        add_text(s5, f"s5-tt-{i}", cx + Inches(0.26), Inches(2.42), Inches(3.2), Inches(0.26), tag, font_name=FONT_MONO, size=9.5, color=C_OCEAN, bold=True)
        add_text(s5, f"s5-tn-{i}", cx + Inches(0.26), Inches(2.74), Inches(3.2), Inches(0.35), title, size=15, color=C_NAVY, bold=True)
        add_text(s5, f"s5-tb-{i}", cx + Inches(0.26), Inches(3.16), Inches(3.2), Inches(1.05), body, size=12, color=C_MUTED, line_spacing=1.35)

    # Bottom row: 2 wider cards (Kemahasiswaan & Publik)
    bot_roles = [
        ("04 · DIREKTORAT KEMAHASISWAAN", "Pengesah Resmi & Pengunci LPJ", "Meninjau proposal & LPJ, meminta revisi bila kurang lengkap, dan mengesahkan dokumen secara permanen dengan tanda tangan digital resmi.", C_NAVY, True),
        ("05 · MAHASISWA & PUBLIK KAMPUS", "Pengawas Transparansi Terbuka", "Mengakses Portal Audit tanpa perlu akun untuk melihat realisasi anggaran, jejak pengesahan, dan membuka langsung seluruh dokumen bukti.", C_SURFACE2, False),
    ]
    for i, (tag, title, body, bgc, is_dark) in enumerate(bot_roles):
        bx = Inches(0.75 + i * 6.08)
        bname = "!!hero-panel" if i == 0 else "s5-bot-2"
        add_rect(s5, bname, bx, Inches(4.65), Inches(5.75), Inches(2.15), fill_color=bgc, line_color=None if is_dark else C_LINE, rounded=True)
        if i == 0:
            add_rect(s5, "!!accent-stripe", bx, Inches(4.65), Inches(0.09), Inches(2.15), fill_color=C_SKY)
        add_text(s5, f"s5-bt-{i}", bx + Inches(0.3), Inches(4.88), Inches(5.15), Inches(0.26), tag, font_name=FONT_MONO, size=9.5, color=C_SKY if is_dark else C_OCEAN, bold=True)
        add_text(s5, f"s5-bn-{i}", bx + Inches(0.3), Inches(5.2), Inches(5.15), Inches(0.35), title, size=15.5, color=C_SURFACE if is_dark else C_NAVY, bold=True)
        add_text(s5, f"s5-bb-{i}", bx + Inches(0.3), Inches(5.62), Inches(5.15), Inches(1.0), body, size=12, color=C_MIST if is_dark else C_MUTED, line_spacing=1.35)

    # =========================================================================
    # SLIDE 6: ALUR KERJA SEDERHANA (4 Spacious Steps + Auto-Bundle Highlight)
    # =========================================================================
    s6 = prs.slides.add_slide(blank)
    set_slide_bg(s6, C_BG)
    add_morph_transition(s6)
    add_chrome(s6, 6, "02 · ALUR KERJA")

    add_editorial_title(
        s6,
        "s6-title",
        Inches(0.75),
        Inches(1.18),
        Inches(11.8),
        Inches(0.75),
        "Empat langkah sederhana dari ",
        "proposal hingga LPJ tersertifikasi",
        size=30,
    )

    add_rect(s6, "!!accent-stripe", Inches(1.4), Inches(2.68), Inches(10.5), Inches(0.04), fill_color=C_MIST)

    steps = [
        ("01", "Ajukan Proposal", "Ormawa mengunggah proposal & rencana anggaran kegiatan."),
        ("02", "Setujui & Cairkan", "Kemahasiswaan menyetujui proposal, lalu Biro Keuangan mencairkan dana."),
        ("03", "Scan Nota & Submit", "Ormawa memindai foto nota AI lalu mengirim LPJ yang dibundel otomatis."),
        ("04", "Sah & Terbuka", "Kemahasiswaan mengesahkan LPJ secara permanen dan tampil di Portal Audit."),
    ]
    for i, (num, st, sd) in enumerate(steps):
        sx = Inches(0.75 + i * 3.03)
        add_rect(s6, f"s6-b-{i}", sx + Inches(1.04), Inches(2.35), Inches(0.66), Inches(0.66), fill_color=C_NAVY if i == 3 else C_OCEAN, rounded=True)
        add_text(s6, f"s6-bn-{i}", sx + Inches(1.04), Inches(2.5), Inches(0.66), Inches(0.35), num, font_name=FONT_MONO, size=13, color=C_SURFACE, bold=True, align=PP_ALIGN.CENTER)

        cname = f"!!card-{i+1}" if i < 3 else "s6-card-4"
        add_rect(s6, cname, sx, Inches(3.22), Inches(2.74), Inches(2.15), fill_color=C_SURFACE, line_color=C_LINE, rounded=True)
        add_text(s6, f"s6-st-{i}", sx + Inches(0.22), Inches(3.48), Inches(2.3), Inches(0.38), st, size=14.5, color=C_NAVY, bold=True, align=PP_ALIGN.CENTER)
        add_text(s6, f"s6-sd-{i}", sx + Inches(0.22), Inches(3.96), Inches(2.3), Inches(1.2), sd, size=12, color=C_MUTED, align=PP_ALIGN.CENTER, line_spacing=1.35)

    # Bottom highlight box: Auto-Build Full LPJ
    add_rect(s6, "!!hero-panel", Inches(0.75), Inches(5.72), Inches(11.833), Inches(1.18), fill_color=C_NAVY, rounded=True)
    add_text(s6, "s6-hl-t", Inches(1.08), Inches(5.92), Inches(11.1), Inches(0.28), "KEUNGGULAN UTAMA · PENGGABUNGAN LPJ & NOTA OTOMATIS", font_name=FONT_MONO, size=10, color=C_SKY, bold=True)
    add_text(
        s6,
        "s6-hl-b",
        Inches(1.08),
        Inches(6.26),
        Inches(11.1),
        Inches(0.52),
        "Berkas LPJ Ormawa  +  Tabel Rekap Nota Belanja  +  Lampiran Foto Setiap Nota  →  Disatukan otomatis menjadi 1 dokumen utuh sebelum dikunci.",
        size=13.5,
        color=C_SURFACE,
    )

    # =========================================================================
    # SLIDE 7: PORTAL AUDIT TERBUKA KAMPUS
    # =========================================================================
    s7 = prs.slides.add_slide(blank)
    set_slide_bg(s7, C_BG)
    add_morph_transition(s7)
    add_chrome(s7, 7, "03 · PORTAL AUDIT TERBUKA")

    add_editorial_title(
        s7,
        "s7-title",
        Inches(0.75),
        Inches(1.18),
        Inches(11.8),
        Inches(0.75),
        "Portal Audit Kampus: ",
        "transparan dan bisa dicek siapa saja",
        size=30,
    )

    # Left: Clean visual preview (non-technical labels!)
    add_rect(s7, "!!hero-panel", Inches(0.75), Inches(2.2), Inches(7.35), Inches(4.65), fill_color=C_SURFACE, line_color=C_LINE, line_pt=1.2, rounded=True)
    add_rect(s7, "!!accent-stripe", Inches(0.75), Inches(2.2), Inches(7.35), Inches(0.08), fill_color=C_OCEAN)

    add_text(s7, "s7-p-top", Inches(1.08), Inches(2.48), Inches(6.7), Inches(0.28), "CONTOH HALAMAN INSPEKSI KEGIATAN  ·  STATUS: TERSERTIFIKASI", font_name=FONT_MONO, size=9.5, color=C_OK, bold=True)
    add_text(s7, "s7-p-h", Inches(1.08), Inches(2.84), Inches(6.7), Inches(0.42), "Musyawarah Kerja & Pelatihan Kepemimpinan 2026", size=17, color=C_NAVY, bold=True)
    add_rect(s7, "s7-p-div", Inches(1.08), Inches(3.38), Inches(6.7), Inches(0.012), fill_color=C_LINE)

    audit_rows = [
        ("01 · Persetujuan Proposal", "Disahkan Kemahasiswaan", "Tercatat Permanen"),
        ("02 · Pencairan Dana", "Dicatat Biro Keuangan", "Bukti Transfer Tersedia"),
        ("03 · Pengesahan LPJ Final", "Bundel LPJ + Semua Nota", "Segel Digital Terkunci"),
    ]
    for i, (st, sub, badge) in enumerate(audit_rows):
        ry = Inches(3.55 + i * 0.70)
        add_text(s7, f"s7-as-{i}", Inches(1.08), ry, Inches(3.5), Inches(0.28), st, size=12.5, color=C_NAVY, bold=True)
        add_text(s7, f"s7-ab-{i}", Inches(1.08), ry + Inches(0.30), Inches(3.5), Inches(0.26), sub, size=10.5, color=C_MUTED)
        add_text(s7, f"s7-ag-{i}", Inches(4.8), ry + Inches(0.10), Inches(2.95), Inches(0.32), badge, font_name=FONT_MONO, size=10, color=C_OCEAN, bold=True, align=PP_ALIGN.RIGHT)

    add_rect(s7, "s7-p-box", Inches(1.08), Inches(5.72), Inches(6.7), Inches(0.88), fill_color=C_SURFACE2, line_color=C_LINE, rounded=True)
    add_text(s7, "s7-p-docs", Inches(1.3), Inches(5.86), Inches(6.25), Inches(0.62), "DOKUMEN BUKTI YANG BISA LANGSUNG DIBUKA:\nProposal PDF   ·   Bukti Transfer Bank   ·   Foto Nota Belanja   ·   Full LPJ PDF", size=11, color=C_NAVY, bold=True, line_spacing=1.35)

    # Right: 3 spacious benefit callouts
    callouts = [
        ("PENCARIAN MUDAH", "Cari kegiatan berdasarkan nama acara, organisasi mahasiswa, atau kode transaksi resmi."),
        ("BUKTI LANGSUNG TERLIHAT", "Warga kampus tidak perlu meminta berkas manual — Proposal, Nota, Bukti Transfer, dan LPJ langsung terbuka."),
        ("SERAPAN DANA REAL-TIME", "Persentase pencairan anggaran dan jumlah LPJ yang sudah sah tampil otomatis dan selalu mutakhir."),
    ]
    for i, (ct, cb) in enumerate(callouts):
        cy = Inches(2.2 + i * 1.6)
        add_rect(s7, f"!!card-{i+1}", Inches(8.42), cy, Inches(4.16), Inches(1.42), fill_color=C_SURFACE, line_color=C_LINE, rounded=True)
        add_text(s7, f"s7-ct-{i}", Inches(8.7), cy + Inches(0.2), Inches(3.6), Inches(0.28), ct, font_name=FONT_MONO, size=10, color=C_OCEAN, bold=True)
        add_text(s7, f"s7-cb-{i}", Inches(8.7), cy + Inches(0.52), Inches(3.6), Inches(0.78), cb, size=11.5, color=C_MUTED, line_spacing=1.32)

    # =========================================================================
    # SLIDE 8: JAMINAN KEAMANAN & KEANDALAN (Non-Technical Language!)
    # =========================================================================
    s8 = prs.slides.add_slide(blank)
    set_slide_bg(s8, C_BG)
    add_morph_transition(s8)
    add_chrome(s8, 8, "03 · JAMINAN KEAMANAN")

    add_editorial_title(
        s8,
        "s8-title",
        Inches(0.75),
        Inches(1.18),
        Inches(11.8),
        Inches(0.75),
        "Empat perlindungan utama untuk ",
        "menjaga integritas anggaran",
        size=30,
    )

    sec_items = [
        ("AKSES TERVERIFIKASI RESMI", "Hanya pejabat Kemahasiswaan yang terdaftar resmi oleh Admin Universitas yang dapat mengesahkan proposal dan LPJ. Pihak asing langsung ditolak otomatis."),
        ("DETEKSI OTOMATIS NOTA GANDA", "Setiap foto nota belanja diberi sidik jari digital unik sehingga struk yang sama mustahil diajukan ulang di kegiatan lain."),
        ("PENJAGA BATAS ANGGARAN", "Pencairan dana oleh Biro Keuangan otomatis dicegah apabila melebihi batas anggaran yang disetujui, kecuali ada persetujuan khusus pimpinan."),
        ("SISTEM JUJUR & PERMANEN", "Tidak ada data simulasi atau pengisian otomatis palsu. Setiap hasil baca nota AI dan pengesahan dokumen tersimpan permanen serta dapat diaudit kapan saja."),
    ]
    for i, (st, sb) in enumerate(sec_items):
        col = i % 2
        row = i // 2
        sx = Inches(0.75 + col * 6.08)
        sy = Inches(2.22 + row * 2.02)
        cname = f"!!card-{i+1}" if i < 3 else "s8-card-4"
        add_rect(s8, cname, sx, sy, Inches(5.75), Inches(1.78), fill_color=C_SURFACE, line_color=C_LINE, rounded=True)
        add_rect(s8, f"s8-l-{i}", sx, sy, Inches(0.09), Inches(1.78), fill_color=C_OCEAN if col == 0 else C_NAVY)
        add_text(s8, f"s8-t-{i}", sx + Inches(0.3), sy + Inches(0.22), Inches(5.2), Inches(0.3), st, font_name=FONT_MONO, size=10.5, color=C_OCEAN, bold=True)
        add_text(s8, f"s8-b-{i}", sx + Inches(0.3), sy + Inches(0.6), Inches(5.2), Inches(1.05), sb, size=12, color=C_MUTED, line_spacing=1.35)

    add_rect(s8, "!!hero-panel", Inches(0.75), Inches(6.32), Inches(11.833), Inches(0.64), fill_color=C_SURFACE2, line_color=C_LINE, rounded=True)
    add_rect(s8, "!!accent-stripe", Inches(0.75), Inches(6.32), Inches(0.09), Inches(0.64), fill_color=C_OK)
    add_text(
        s8,
        "s8-ver",
        Inches(1.08),
        Inches(6.48),
        Inches(11.2),
        Inches(0.35),
        "Seluruh alur dari pengajuan proposal, pencairan, pemindaian nota AI, hingga pengesahan LPJ telah diuji dan siap digunakan.",
        size=12.5,
        color=C_OK,
        bold=True,
    )

    # =========================================================================
    # SLIDE 9: KESIMPULAN & PENUTUP (Deep Navy Closing)
    # =========================================================================
    s9 = prs.slides.add_slide(blank)
    set_slide_bg(s9, C_NAVY)
    add_morph_transition(s9, duration_ms=850)
    add_chrome(s9, 9, "04 · KESIMPULAN", dark=True)

    add_rect(s9, "!!hero-panel", Inches(0.75), Inches(1.25), Inches(11.833), Inches(0.06), fill_color=C_SKY)
    add_rect(s9, "!!accent-stripe", Inches(0.75), Inches(6.38), Inches(11.833), Inches(0.015), fill_color=RGBColor(0x2E, 0x4C, 0x77))

    add_editorial_title(
        s9,
        "s9-title",
        Inches(0.75),
        Inches(1.58),
        Inches(11.8),
        Inches(1.3),
        "Transparansi anggaran kampus yang nyata,\n",
        "mudah dipakai & terpercaya",
        size=36,
        dark=True,
    )

    conclusions = [
        ("01 · AKUNTABILITAS", "Bukti Tidak Dapat Diubah", "LPJ final beserta seluruh lampiran nota digabungkan dan dikunci secara permanen sehingga menghilangkan keraguan saat audit."),
        ("02 · EFISIENSI KERJA", "Hemat Waktu Administrasi", "Pemindaian nota otomatis berbasis AI dan penggabungan berkas otomatis memangkas pekerjaan manual bendahara dan staf."),
        ("03 · SIAP DITERAPKAN", "Ramah bagi Semua Pihak", "Mahasiswa tidak dibebani kerumitan teknis, sementara seluruh warga kampus mendapat akses transparansi terbuka."),
    ]
    for i, (k, t, b) in enumerate(conclusions):
        cx = Inches(0.75 + i * 4.05)
        add_rect(s9, f"!!card-{i+1}", cx, Inches(3.25), Inches(3.73), Inches(2.75), fill_color=RGBColor(0x23, 0x42, 0x6E), line_color=RGBColor(0x35, 0x58, 0x89), rounded=True)
        add_text(s9, f"s9-k-{i}", cx + Inches(0.28), Inches(3.52), Inches(3.15), Inches(0.28), k, font_name=FONT_MONO, size=10, color=C_SKY, bold=True)
        add_text(s9, f"s9-t-{i}", cx + Inches(0.28), Inches(3.88), Inches(3.15), Inches(0.42), t, size=16, color=C_SURFACE, bold=True)
        add_text(s9, f"s9-b-{i}", cx + Inches(0.28), Inches(4.4), Inches(3.15), Inches(1.4), b, size=12, color=C_MIST, line_spacing=1.38)

    add_text(s9, "s9-foot-l", Inches(0.75), Inches(6.6), Inches(7.0), Inches(0.4), "Terima Kasih  ·  KampusLedger", size=15, color=C_SURFACE, bold=True)
    add_text(s9, "s9-foot-r", Inches(7.8), Inches(6.64), Inches(4.78), Inches(0.35), "Transparansi & Keaslian LPJ Organisasi Mahasiswa", font_name=FONT_MONO, size=10, color=C_SKY, align=PP_ALIGN.RIGHT)

    prs.save(OUTPUT_PATH)

    # Programmatic sanity check: verify no two text-bearing shapes overlap on any slide
    overlaps = []
    for si, slide in enumerate(prs.slides, 1):
        tboxes = [s for s in slide.shapes if s.has_text_frame and s.text_frame.text.strip()]
        for a_i in range(len(tboxes)):
            for b_i in range(a_i + 1, len(tboxes)):
                a, b = tboxes[a_i], tboxes[b_i]
                ax1, ay1, ax2, ay2 = a.left, a.top, a.left + a.width, a.top + a.height
                bx1, by1, bx2, by2 = b.left, b.top, b.left + b.width, b.top + b.height
                if ax1 < bx2 and ax2 > bx1 and ay1 < by2 and ay2 > by1:
                    overlaps.append((si, a.name, b.name))

    print(f"Generated: {OUTPUT_PATH} ({len(prs.slides)} slides, textbox_overlaps={len(overlaps)})")
    if overlaps:
        for o in overlaps:
            print("  OVERLAP:", o)


if __name__ == "__main__":
    build_presentation()
