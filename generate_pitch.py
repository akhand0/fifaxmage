import os
import sys
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
)
from reportlab.pdfgen import canvas

# ── BRAND COLOR PALETTE ──
PRIMARY_NAVY = HexColor("#0a0e1a")    # Midnight Sky
SECONDARY_NAVY = HexColor("#111827")  # Deep Space
EMERALD_GREEN = HexColor("#00e676")   # Pitch Green
NEON_GOLD = HexColor("#ffd700")       # Champion Gold
LIGHT_GREY = HexColor("#f3f4f6")      # Card Background
BORDER_GREY = HexColor("#e5e7eb")     # Card border
TEXT_DARK = HexColor("#1f2937")       # Body Text Primary
TEXT_MUTED = HexColor("#4b5563")      # Body Text Secondary

class NumberedCanvas(canvas.Canvas):
    """
    Two-pass canvas to calculate the total page count dynamically
    and draw premium corporate headers and footers.
    """
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        
        # Don't draw headers/footers on the cover page (Page 1)
        if self._pageNumber == 1:
            self.restoreState()
            return

        # ── Header ──
        self.setFont("Helvetica-Bold", 8)
        self.setFillColor(HexColor("#6b7280"))
        self.drawString(54, 750, "FIFAxMage — 2026 WORLD CUP AI TACTICAL SIMULATOR")
        
        self.setStrokeColor(HexColor("#e5e7eb"))
        self.setLineWidth(0.5)
        self.line(54, 742, 558, 742)

        # ── Footer ──
        self.line(54, 55, 558, 55)
        
        self.setFont("Helvetica", 8)
        self.setFillColor(HexColor("#9ca3af"))
        self.drawString(54, 42, "CONFIDENTIAL — FOR INVESTOR REVIEW ONLY")
        
        page_str = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(558, 42, page_str)
        
        self.restoreState()

def create_pitch_pdf(filename="fifaxmage_investor_pitch.pdf"):
    # Margins: 0.75in (54 pt) top/bottom/sides. Printable height: ~684 pt
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=72,
        bottomMargin=72
    )

    styles = getSampleStyleSheet()
    
    # ── CUSTOM PARAGRAPH STYLES ──
    title_style = ParagraphStyle(
        'CoverTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=32,
        leading=38,
        textColor=PRIMARY_NAVY,
        spaceAfter=15
    )
    
    subtitle_style = ParagraphStyle(
        'CoverSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=14,
        leading=18,
        textColor=EMERALD_GREEN,
        spaceAfter=40
    )
    
    cover_meta_style = ParagraphStyle(
        'CoverMeta',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=15,
        textColor=TEXT_MUTED
    )
    
    h1_style = ParagraphStyle(
        'PitchH1',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=20,
        leading=24,
        textColor=PRIMARY_NAVY,
        spaceAfter=4,
        keepWithNext=True
    )

    h2_style = ParagraphStyle(
        'PitchH2',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=13,
        leading=16,
        textColor=SECONDARY_NAVY,
        spaceBefore=14,
        spaceAfter=6,
        keepWithNext=True
    )

    body_style = ParagraphStyle(
        'PitchBody',
        parent=styles['BodyText'],
        fontName='Helvetica',
        fontSize=10,
        leading=14.5,
        textColor=TEXT_DARK,
        spaceAfter=8
    )

    bullet_style = ParagraphStyle(
        'PitchBullet',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9.5,
        leading=14,
        textColor=TEXT_DARK,
        leftIndent=15,
        firstLineIndent=-10,
        spaceAfter=5
    )

    card_header_style = ParagraphStyle(
        'CardHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=14,
        textColor=PRIMARY_NAVY,
        spaceAfter=4
    )

    card_body_style = ParagraphStyle(
        'CardBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=TEXT_DARK
    )

    stat_num_style = ParagraphStyle(
        'StatNumber',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=28,
        leading=32,
        textColor=EMERALD_GREEN,
        alignment=1 # Center
    )

    stat_label_style = ParagraphStyle(
        'StatLabel',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=9,
        leading=11,
        textColor=PRIMARY_NAVY,
        alignment=1 # Center
    )

    story = []

    # =========================================================================
    # ── PAGE 1: COVER PAGE
    # =========================================================================
    story.append(Spacer(1, 100))
    
    # Visual accent bar
    bar_data = [['']]
    bar_table = Table(bar_data, colWidths=[80], rowHeights=[6])
    bar_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), EMERALD_GREEN),
        ('BOTTOMPADDING', (0,0), (-1,-1), 0),
        ('TOPPADDING', (0,0), (-1,-1), 0),
    ]))
    story.append(bar_table)
    story.append(Spacer(1, 15))
    
    story.append(Paragraph("FIFA<font color='#00e676'>x</font>Mage", title_style))
    story.append(Paragraph("THE 2026 WORLD CUP 'WHAT IF?' TACTICAL SIMULATOR", subtitle_style))
    
    story.append(Spacer(1, 80))
    
    # Cover Box Detail
    pitch_summary = (
        "<b>Putting Football Fans in the Manager's Seat.</b><br/>"
        "FIFAxMage is a turn-based tactical playground allowing fans to select real World Cup fixtures, "
        "intervene in real-time, execute custom substitutions, apply strategic sliders, and watch "
        "Gemini-powered AI generate alternate match timelines, live broadcasts, and narrative dossiers."
    )
    
    summary_table = Table([[Paragraph(pitch_summary, ParagraphStyle('SummText', parent=body_style, fontSize=11, leading=16))]], colWidths=[400])
    summary_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), LIGHT_GREY),
        ('BORDER', (0,0), (-1,-1), 1, BORDER_GREY),
        ('TOPPADDING', (0,0), (-1,-1), 14),
        ('BOTTOMPADDING', (0,0), (-1,-1), 14),
        ('LEFTPADDING', (0,0), (-1,-1), 16),
        ('RIGHTPADDING', (0,0), (-1,-1), 16),
    ]))
    story.append(summary_table)
    
    story.append(Spacer(1, 90))
    
    # Metadata Footer
    meta_text = (
        "<b>Presenter:</b> Core AI Management Team<br/>"
        "<b>Confidentiality:</b> SEC Class-A Investor Pitch<br/>"
        "<b>Target Market:</b> $32 Billion Global Fantasy & Football Analytics Industry"
    )
    story.append(Paragraph(meta_text, cover_meta_style))
    
    story.append(PageBreak())

    # =========================================================================
    # ── PAGE 2: THE CORE OPPORTUNITY (PROBLEM & SOLUTION)
    # =========================================================================
    story.append(Paragraph("The Core Opportunity", h1_style))
    story.append(Spacer(1, 8))
    
    opp_intro = (
        "Football is the world's most popular sport, with over <b>5 billion global fans</b>. "
        "Every single matchday, fans express passionate opinions about coaching decisions: "
        "<i>'Why did he sub that forward?'</i>, <i>'We should have played a 3-4-3!'</i>, "
        "or <i>'A high-pressing strategy would have crushed their midfield!'</i>. "
        "However, fans have had no scientific, interactive way to validate these tactical ideas—until now."
    )
    story.append(Paragraph(opp_intro, body_style))
    story.append(Spacer(1, 10))

    # Grid for Problem vs Solution Cards
    prob_p = Paragraph(
        "<b>THE FAN'S DILEMMA</b><br/>"
        "Traditional video games (FIFA/FC, Football Manager) are active gameplay engines. They "
        "require hours of manual gaming and cannot quickly download or sync a specific real-world match "
        "situation at a specific minute (e.g. minute 66' of Brazil vs Morocco in the World Cup) for a quick "
        "tactical 'what-if' sandbox.",
        card_body_style
    )
    
    sol_p = Paragraph(
        "<b>THE AI SOLUTION</b><br/>"
        "FIFAxMage provides an instantaneous, zero-latency sandbox. By leveraging LLM reasoning and structured sports "
        "data, fans make decisions in seconds and see realistic alternate projections unfold via streaming SSE broadcast "
        "commentary, dynamic pitch charts, and aggregated timeline results.",
        card_body_style
    )

    opportunity_table = Table([[prob_p, sol_p]], colWidths=[240, 240])
    opportunity_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (0,0), LIGHT_GREY),
        ('BACKGROUND', (1,0), (1,0), HexColor("#e8f5e9")), # Soft green
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('TOPPADDING', (0,0), (-1,-1), 12),
        ('BOTTOMPADDING', (0,0), (-1,-1), 12),
        ('LEFTPADDING', (0,0), (-1,-1), 12),
        ('RIGHTPADDING', (0,0), (-1,-1), 12),
        ('BOX', (0,0), (0,0), 1, BORDER_GREY),
        ('BOX', (1,0), (1,0), 1, HexColor("#81c784")),
    ]))
    story.append(opportunity_table)
    story.append(Spacer(1, 20))

    story.append(Paragraph("Why The 2026 World Cup?", h2_style))
    story.append(Paragraph(
        "The 2026 FIFA World Cup will be the biggest sporting event in human history, featuring <b>48 teams</b>, "
        "<b>104 matches</b>, and expected viewership exceeding <b>6 billion people</b> across the US, Canada, and Mexico. "
        "This global spectacle presents an unprecedented window to capture viral fan engagement, establish corporate sports partnerships, "
        "and scale a turn-based interactive platform.",
        body_style
    ))
    
    # Key Stats block
    stat_col_w = [160, 160, 160]
    stat_table = Table([
        [
            Paragraph("6.0B+", stat_num_style), 
            Paragraph("$32.2B", stat_num_style), 
            Paragraph("78%", stat_num_style)
        ],
        [
            Paragraph("World Cup Viewers", stat_label_style),
            Paragraph("Fantasy Sports Market", stat_label_style),
            Paragraph("Fan Second-Screen Action", stat_label_style)
        ]
    ], colWidths=stat_col_w)
    stat_table.setStyle(TableStyle([
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('LINEBELOW', (0,0), (-1,0), 0.5, BORDER_GREY),
    ]))
    story.append(Spacer(1, 10))
    story.append(stat_table)

    story.append(PageBreak())

    # =========================================================================
    # ── PAGE 3: PRODUCT EXPERIENCE & CORE USER WORKFLOW
    # =========================================================================
    story.append(Paragraph("The Product Experience", h1_style))
    story.append(Spacer(1, 8))
    
    story.append(Paragraph(
        "FIFAxMage is built from the ground up to offer a highly visual, addictive, and frictionless "
        "user journey. A user can transition from a curiosity about a match result to a detailed, turn-based "
        "tactical coaching campaign in under 60 seconds.",
        body_style
    ))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Use Case Walkthrough: Rewriting Brazil vs Morocco", h2_style))
    story.append(Paragraph("• <b>Step 1: Match & State Selection</b>", bullet_style))
    story.append(Paragraph(
        "The user selects the blockbuster Group Stage clash at Gillette Stadium (Real score: 2-1). "
        "They slide the timeline handle to minute 66' when the score is locked at 1-1. The frontend "
        "sends a request to the server, which aggregates the match state: which players are on the field, "
        "cards received, and formations.",
        bullet_style
    ))
    story.append(Paragraph("• <b>Step 2: Tactical Manager Interventions</b>", bullet_style))
    story.append(Paragraph(
        "Seeing Endrick struggling against Morocco's low block, the manager makes shifts:<br/>"
        "1. <b>Substitutions</b>: Subs off Endrick for fresh winger <b>Gabriel Martinelli</b>.<br/>"
        "2. <b>Formation</b>: Switches the team from 4-2-3-1 to an aggressive, wide <b>3-4-3</b>.<br/>"
        "3. <b>Style & Instructions</b>: Drags the style slider to 'Ultra Attacking' and checks 'Wing Play' and 'High Press'.",
        bullet_style
    ))
    story.append(Paragraph("• <b>Step 3: Streaming AI Commentary</b>", bullet_style))
    story.append(Paragraph(
        "The manager clicks SIMULATE. The screen changes to a dark stadium environment. An animated clock ticks "
        "and crowd noise rises. A live Server-Sent Events (SSE) stream powered by Gemini 3.5 Flash begins broadcasting "
        "commentary in real-time, matching active SVG coordinates shifts, tackles, and shots on the pitch.",
        bullet_style
    ))
    story.append(Paragraph("• <b>Step 4: Turn-Based Auto-Pause Interactions</b>", bullet_style))
    story.append(Paragraph(
        "With the 'Auto-Pause' feature checked, the simulator progresses exactly 15 minutes of game time. "
        "At minute 81', the simulator automatically pauses. The manager reviews the state (Brazil leading 2-1) and "
        "shifts to a 'Balanced' defensive setup to protect the lead, click RESUME, and lets the final minutes tick down.",
        bullet_style
    ))
    story.append(Paragraph("• <b>Step 5: Reality vs. Fantasy Dashboard</b>", bullet_style))
    story.append(Paragraph(
        "At full-time, the results screen displays a side-by-side comparison of the real match (2-1 Brazil victory) "
        "vs. the manager's simulated outcome (3-1 Brazil victory), accompanied by an interactive timeline, "
        "interval-by-interval performance dossiers, and a certified Board Manager Rating.",
        bullet_style
    ))

    story.append(PageBreak())

    # =========================================================================
    # ── PAGE 4: PREMIUM FRONTEND TECHNOLOGIES
    # =========================================================================
    story.append(Paragraph("Visual & Frontend Engineering", h1_style))
    story.append(Spacer(1, 8))
    
    story.append(Paragraph(
        "A premium product demands state-of-the-art visuals. FIFAxMage features a high-fidelity "
        "single-page application utilizing pure vanilla CSS3, canvas particles, and SVG rendering engines. "
        "The visuals are built to wow users instantly and feel incredibly premium.",
        body_style
    ))
    story.append(Spacer(1, 10))

    # Grid for Pitch vs Timeline rendering details
    pitch_p = Paragraph(
        "<b>ACTIVE SVG FOOTBALL FIELD</b><br/>"
        "The pitch is drawn as a responsive SVG layout with high-contrast turf stripes, custom-shadowed jersey markers, and "
        "automatic player positioning. Users can drag-and-drop players anywhere on the grass grid, overriding preset formations, "
        "which compiles custom coordinates loaded directly into the AI simulator's spatial reasoning engine.",
        card_body_style
    )

    tack_p = Paragraph(
        "<b>LIVE GAMEPLAY REPRESENTATION</b><br/>"
        "During playback, the pitch comes alive! Circles drift naturally based on tactical intensity. "
        "With our latest updates, <b>ball tackles</b> and <b>player injuries</b> are fully animated. Opponents slide and clash "
        "(rendering a visual '💥' explosion) and tackle the ball loose. Injured players turn grey and freeze in place "
        "while medical icons ('🏥') flash above them as the ball rolls to a halt.",
        card_body_style
    )

    comm_p = Paragraph(
        "<b>REAL-TIME BROADCAST ENGINE</b><br/>"
        "The Server-Sent Events commentary stream outputs highly dramatic commentary at sub-second intervals. "
        "The frontend catches these chunks, types them out like a sports ticker, flashes the scoreboard on goals, "
        "and triggers corresponding animation states (e.g. kicking off, taking a shot, or calling physios) on the field.",
        card_body_style
    )

    fe_table = Table([[pitch_p, tack_p], [comm_p, '']], colWidths=[240, 240])
    fe_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (0,0), LIGHT_GREY),
        ('BACKGROUND', (1,0), (1,0), LIGHT_GREY),
        ('BACKGROUND', (0,1), (0,1), LIGHT_GREY),
        ('SPAN', (0,1), (1,1)), # Span the second row for clean layout
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('TOPPADDING', (0,0), (-1,-1), 12),
        ('BOTTOMPADDING', (0,0), (-1,-1), 12),
        ('LEFTPADDING', (0,0), (-1,-1), 12),
        ('RIGHTPADDING', (0,0), (-1,-1), 12),
        ('BOX', (0,0), (-1,-1), 1, BORDER_GREY),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_GREY),
    ]))
    story.append(fe_table)

    story.append(PageBreak())

    # =========================================================================
    # ── PAGE 5: SYSTEM CORES (AI SWARM & ELASTIC MCP)
    # =========================================================================
    story.append(Paragraph("AI Swarm & Data Architecture", h1_style))
    story.append(Spacer(1, 8))
    
    story.append(Paragraph(
        "The core intelligence is driven by a decentralized swarm of AI agents created via "
        "<b>Google's Agent Development Kit (ADK)</b>. Rather than relying on a single slow, generic prompt, "
        "the workload is distributed across specialized sub-agents orchestrated by a Root Agent.",
        body_style
    ))
    story.append(Spacer(1, 10))

    # Agents List
    story.append(Paragraph("1. The Root Orchestrator (fifaxmage)", h2_style))
    story.append(Paragraph(
        "Manages the overall conversation, sets current focus matches, parses API tactical parameters, "
        "coordinates sub-agent outputs, and wraps simulation timelines into API JSON blocks.",
        body_style
    ))

    story.append(Paragraph("2. The Scenario Simulator (scenario_simulator)", h2_style))
    story.append(Paragraph(
        "The mathematical brain. Gathers the simulation context and maps player attributes, fatigue, styles, "
        "and instructions against the opponent's metrics to project a highly realistic sequence of events, "
        "divergent scorelines, and tactical manager ratings (1-10) with board explanations.",
        body_style
    ))

    story.append(Paragraph("3. The Match Analyst (match_analyst)", h2_style))
    story.append(Paragraph(
        "Responsible for detailed sports query lookups. It utilizes Elasticsearch indices and local files "
        "via a Model Context Protocol (MCP) server to find squads, real match rosters, and event states.",
        body_style
    ))

    story.append(Paragraph("4. Live Crawlers & Web Agents (crawl_agent & search)", h2_style))
    story.append(Paragraph(
        "Using structured APIs and automated Google searches, these agents fetch breaking real-world transfer rumors, "
        "standing modifications, and top scorers, bulk-indexing them into Elasticsearch to keep the data layer evergreen.",
        body_style
    ))

    story.append(Spacer(1, 15))
    
    # Elasticsearch Callout Card
    db_card_text = (
        "<b>🏛️ ELASTICSEARCH INGESTION & MCP DATA LAYER</b><br/>"
        "Matches, squads, and crawled items are structured into dedicated index maps "
        "(worldcup-matches, worldcup-squads, live-matches, live-standings) in Elasticsearch. "
        "This allows the LLM to query players and statistics semantically via the MCP server, "
        "offering zero-latency, context-rich football intelligence during simulations."
    )
    db_card = Table([[Paragraph(db_card_text, card_body_style)]], colWidths=[490])
    db_card.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), HexColor("#e8eaf6")), # Muted blue card
        ('BOX', (0,0), (-1,-1), 1, HexColor("#c5cae9")),
        ('TOPPADDING', (0,0), (-1,-1), 10),
        ('BOTTOMPADDING', (0,0), (-1,-1), 10),
        ('LEFTPADDING', (0,0), (-1,-1), 12),
        ('RIGHTPADDING', (0,0), (-1,-1), 12),
    ]))
    story.append(db_card)

    story.append(PageBreak())

    # =========================================================================
    # ── PAGE 6: MULTI-STAGE GAME MECHANICS & TIMELINE INTEGRITY
    # =========================================================================
    story.append(Paragraph("Advanced Game Mechanics", h1_style))
    story.append(Spacer(1, 8))
    
    story.append(Paragraph(
        "FIFAxMage goes beyond simple single-query static simulations. By dividing a match into "
        "dynamic turn-based intervals, the app simulates real-world coaching pressure and tactical adaptability.",
        body_style
    ))
    story.append(Spacer(1, 10))

    story.append(Paragraph("🔄 Multi-Segment Merging Algorithm", h2_style))
    story.append(Paragraph(
        "When a user runs a turn-based simulation (pausing at 15', 30', etc.), the system executes "
        "multiple isolated API calls to `scenario_simulator`. To maintain timeline integrity, the frontend "
        "applies a strict multi-segment merging filter:<br/>"
        "• <b>Segment 1 (0' - 15')</b>: Displays simulation events created under the manager's initial strategy.<br/>"
        "• <b>Segment 2 (15' - 30')</b>: Automatically filters out events outside the 15'-30' window, displaying "
        "only the chronological projection generated under the revised strategy.<br/>"
        "• <b>Final Segment (30' - 90')</b>: Runs the final tactical scheme to complete the full-time result.<br/>"
        "• <b>Result</b>: The timeline renderer seamlessly concatenates these ranges, creating a single unified match comparison.",
        body_style
    ))
    
    story.append(Spacer(1, 10))
    
    # Cumulative review details
    story.append(Paragraph("📋 Multi-Stage Manager Dossier", h2_style))
    story.append(Paragraph(
        "Upon completing the match, the manager receives a comprehensive, granular review dossier. "
        "Instead of general text, the backend separates narratives into structured review blocks. "
        "You see exactly what tactical rating was awarded for the first half, what changes were praised in the second half, "
        "and detailed board feedback for each of your key coaching decisions.",
        body_style
    ))
    
    story.append(Spacer(1, 15))

    # Grid for Segment stats
    seg_box = (
        "<b>KEY ENGAGEMENT ADVANTAGE: TURN-BASED COACHING</b><br/>"
        "• <b>Active Retention</b>: Auto-pausing keeps users engaged on-site for minutes rather than seconds.<br/>"
        "• <b>Deep Strategic Depth</b>: Users are forced to adapt to dynamic events (e.g., a simulated opponent goal or an unexpected player injury), driving replayability."
    )
    seg_card = Table([[Paragraph(seg_box, card_body_style)]], colWidths=[490])
    seg_card.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), HexColor("#fff9c4")), # Light gold tint
        ('BOX', (0,0), (-1,-1), 1, HexColor("#fff59d")),
        ('TOPPADDING', (0,0), (-1,-1), 10),
        ('BOTTOMPADDING', (0,0), (-1,-1), 10),
        ('LEFTPADDING', (0,0), (-1,-1), 12),
        ('RIGHTPADDING', (0,0), (-1,-1), 12),
    ]))
    story.append(seg_card)

    story.append(PageBreak())

    # =========================================================================
    # ── PAGE 7: REVENUE, MARKET POTENTIAL & INVESTOR OUTLOOK
    # =========================================================================
    story.append(Paragraph("Market Potential & Growth", h1_style))
    story.append(Spacer(1, 8))
    
    story.append(Paragraph(
        "FIFAxMage addresses a highly lucrative intersection of the <b>$32 Billion fantasy sports market</b>, "
        "second-screen fans engagement, and advanced generative AI gaming. Our low-overhead, highly scalable "
        "architecture is positioned for viral traction.",
        body_style
    ))
    story.append(Spacer(1, 15))

    # Revenue Stream Columns
    rev1 = Paragraph(
        "<b>B2C ADDICTIVE SANDBOX</b><br/>"
        "Premium fan subscriptions ($4.99/mo) unlocking unlimited custom historical match simulations, "
        "unlimited turn-based coaching challenges, custom squads upload, and detailed performance certificates.",
        card_body_style
    )

    rev2 = Paragraph(
        "<b>B2B MEDIA INTEGRATIONS</b><br/>"
        "Whitelabel widgets for major sports broadcasters (ESPN, Sky Sports, DAZN, Bleacher Report). "
        "Imagine an anchor on television during half-time saying: <i>'Go to our website and use the FIFAxMage "
        "sandbox to rewrite the second half right now!'</i>",
        card_body_style
    )

    rev3 = Paragraph(
        "<b>FANTASY LEAGUE PARTNERS</b><br/>"
        "API integrations with major fantasy leagues (Premier League, MLS, La Liga) where managers can "
        "run tactical What-If mockups of their own fantasy rosters to predict weekly performance outcomes.",
        card_body_style
    )

    rev_table = Table([[rev1, rev2, rev3]], colWidths=[160, 160, 160])
    rev_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), LIGHT_GREY),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('TOPPADDING', (0,0), (-1,-1), 12),
        ('BOTTOMPADDING', (0,0), (-1,-1), 12),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
        ('BOX', (0,0), (-1,-1), 1, BORDER_GREY),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_GREY),
    ]))
    story.append(rev_table)
    story.append(Spacer(1, 25))

    story.append(Paragraph("Development Roadmap & Seed Round Call", h2_style))
    story.append(Paragraph(
        "<b>Phase 1 (Completed)</b>: High-fidelity sandbox prototype, SVG drag-and-drop positioning, "
        "streaming SSE commentary, auto-pause tactical reviewer, and integrated local/ES MCP indices.<br/>"
        "<b>Phase 2 (Next 6 Months)</b>: Integration of real-time sports feed webhooks (Opta/SofaScore) to ingest live "
        "World Cup 2026 events automatically. Launching public mobile application (iOS/Android) with sharing plugins "
        "to allow managers to share their ratings and alternate scores directly on TikTok, Instagram, and Twitter/X.<br/>"
        "<b>Phase 3 (Seed Round)</b>: Seeking <b>$2.5M in Seed Capital</b> to finalize high-end media APIs, scale the real-time "
        "Gemini-orchestration cloud clusters, and establish key corporate sponsorships for the 2026 World Cup kickoff.",
        body_style
    ))
    story.append(Spacer(1, 20))

    # Call to action text block
    cta_box = (
        "<b>JOIN US IN REVOLUTIONIZING THE BEAUTIFUL GAME.</b><br/>"
        "Let's empower 6 billion fans to validate their coaching genius. Contact: <b>invest@fifaxmage.ai</b>"
    )
    cta_card = Table([[Paragraph(cta_box, ParagraphStyle('CTAText', parent=card_body_style, textColor=PRIMARY_NAVY, fontSize=9.5, leading=13))]], colWidths=[490])
    cta_card.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), HexColor("#d4edda")), # Soft light green
        ('BOX', (0,0), (-1,-1), 1, HexColor("#c3e6cb")),
        ('TOPPADDING', (0,0), (-1,-1), 10),
        ('BOTTOMPADDING', (0,0), (-1,-1), 10),
        ('LEFTPADDING', (0,0), (-1,-1), 12),
        ('RIGHTPADDING', (0,0), (-1,-1), 12),
    ]))
    story.append(KeepTogether([cta_card]))

    # Build document using NumberedCanvas
    doc.build(story, canvasmaker=NumberedCanvas)

if __name__ == "__main__":
    create_pitch_pdf()
    print("PDF Generation complete: fifaxmage_investor_pitch.pdf")
