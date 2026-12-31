const RATE_PER_SQFT = 2500;

function formatINR(amount) {
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9.\s/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseSlugs(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getWebsiteContext(db) {
  const company = db.prepare("SELECT * FROM company WHERE id=1").get() || {
    name: "Sri Sai Laxmi Builders",
    phone1: "",
    phone2: "",
    email: "",
    address: "",
    additional_address: "",
    tagline: ""
  };
  const services = db.prepare("SELECT * FROM services ORDER BY id ASC").all().map(s => ({
    ...s,
    related_material_slugs: parseSlugs(s.related_material_slugs)
  }));
  const materialsRaw = db.prepare("SELECT * FROM materials ORDER BY sort_order ASC, id ASC").all();
  const brandsStmt = db.prepare("SELECT * FROM material_brands WHERE material_id=? ORDER BY id ASC");
  const materials = materialsRaw.map(m => ({
    ...m,
    brands: brandsStmt.all(m.id)
  }));
  const projects = db.prepare("SELECT * FROM projects ORDER BY id DESC").all();
  const reviewSettings = db.prepare("SELECT * FROM review_settings WHERE id=1").get() || null;
  const reviews = db.prepare("SELECT * FROM reviews ORDER BY id DESC").all();
  return { company, services, materials, projects, reviewSettings, reviews };
}

function contactBlock(company) {
  const phones = [company.phone1, company.phone2].filter(Boolean).join(" / ");
  const lines = [];
  if (phones) lines.push(`• Phone: **${phones}**`);
  if (company.email) lines.push(`• Email: **${company.email}**`);
  if (company.address) lines.push(`• Office: ${company.address}`);
  if (company.additional_address) lines.push(`• Landmark: ${company.additional_address}`);
  return lines.join("\n");
}

function phoneLine(company) {
  return [company.phone1, company.phone2].filter(Boolean).join(" / ");
}

const MATERIAL_SYNONYMS = {
  "quality-cement": ["cement", "ultratech", "ramco", "supergrade", "dalmia", "zuari"],
  "steel": ["tmt", "rebar", "rod", "iron", "structural steel"],
  "ss-steel": ["ss steel", "ss304", "ss 304", "stainless", "railing"],
  "sand": ["sand", "m-sand", "msand", "m sand", "river sand"],
  "electrical": ["electrical", "electric", "wire", "wiring", "switch", "cable", "havells", "finolex", "orbit", "polycab"],
  "pvc": ["pvc", "pipe", "pipes", "plumbing pipe", "ashirvad", "astral"],
  "upvc": ["upvc", "window", "windows", "finesta", "fenesta", "fortune"],
  "doors": ["main door", "door", "doors", "teak", "shutter", "shutters", "wooden frame"],
  "wpc": ["wpc", "toilet door", "bathroom door", "wood plastic"],
  "tiles": ["tile", "tiles", "flooring", "kajaria", "somany", "orient", "orientbell"],
  "paint": ["paint", "painting", "putty", "emulsion", "asian paints", "wall paint"],
  "full-interior-work": ["full interior", "interior work", "interiors", "interior"],
  "sanitary": ["sanitary", "sanitaryware", "washbasin", "toilet", "faucet", "tap", "parryware", "jaquar", "hindware"]
};

const SERVICE_SYNONYMS = {
  "civil-contract": ["civil contract", "civil work", "civil", "house construction", "building construction", "new home", "new house", "build a house", "construct"],
  "painting-work": ["painting work", "paint work", "painter", "wall painting", "repaint", "repainting"],
  "electrical-work": ["electrical work", "electrician", "wiring work"],
  "interior-work": ["interior work", "interiors", "home interior", "room design", "kitchen", "wardrobe", "tv unit", "false ceiling"],
  "plumbing-work": ["plumbing work", "plumber", "plumbing", "pipe work", "water pipe", "bathroom fitting"]
};

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-12)
    .filter(item => item && (item.role === "user" || item.role === "bot") && typeof item.text === "string")
    .map(item => ({ role: item.role, text: item.text.slice(0, 800) }));
}

function extractContext(history, ctx) {
  let lastTopic = null;
  let lastMaterial = null;
  let lastService = null;
  let lastBotAskedArea = false;
  let mentionedProjectType = null;
  let mentionedArea = null;

  for (const item of history) {
    const t = normalize(item.text);
    if (item.role === "user") {
      const aMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:sq\.?\s*ft\.?|sqft|sft|square\s*feet|square\s*foot)\b/);
      if (aMatch) mentionedArea = Number(aMatch[1]);
      if (/\b(new home|new house|villa|apartment|building|flat|independent house|renovation|remodel|commercial|office)\b/.test(t)) {
        const m = t.match(/\b(new home|new house|villa|apartment|building|flat|independent house|renovation|remodel|commercial|office)\b/);
        mentionedProjectType = m[1];
      }
      for (const s of ctx.services) {
        if (t.includes(normalize(s.title)) || (SERVICE_SYNONYMS[s.slug] || []).some(syn => t.includes(syn))) {
          lastService = s;
          lastTopic = "service";
        }
      }
      for (const m of ctx.materials) {
        if (t.includes(normalize(m.name)) || (MATERIAL_SYNONYMS[m.slug] || []).some(syn => t.includes(syn))) {
          lastMaterial = m;
          lastTopic = "material";
        }
      }
    } else if (item.role === "bot") {
      lastBotAskedArea = /built-up area|square feet|sq\.?\s*ft/i.test(item.text) && /\?/.test(item.text);
    }
  }

  return { lastTopic, lastMaterial, lastService, lastBotAskedArea, mentionedProjectType, mentionedArea };
}

function buildServiceReply(service, materials, note = "") {
  const related = service.related_material_slugs
    .map(slug => materials.find(m => m.slug === slug))
    .filter(Boolean);
  const lines = [];
  if (note) lines.push(note, "");
  lines.push(`**${service.title}**`);
  if (related.length) {
    lines.push("Here are the materials and brands we use for this work:");
    for (const m of related) {
      const brandNames = m.brands.map(b => b.name).join(", ");
      lines.push(brandNames ? `• **${m.name}**: ${brandNames}` : `• **${m.name}**`);
    }
  } else {
    lines.push("Our team handles this service according to your site requirements.");
  }
  lines.push("", "Would you like details on any specific material or brand listed above, or are you planning this for a particular type of space?");
  return {
    reply: lines.join("\n"),
    links: [{ label: `Explore ${service.title}`, href: `/services/${service.slug}` }]
  };
}

function buildMaterialReply(material, intro = "") {
  const lines = [];
  if (intro) lines.push(intro, "");
  lines.push(`**${material.name}**`);
  if (material.description) lines.push(material.description);
  if (material.brands.length) {
    lines.push("Available options and brands on our website:");
    for (const b of material.brands) {
      const extra = b.description && b.description !== material.description ? ` — ${b.description}` : "";
      lines.push(`• **${b.name}**${extra}`);
    }
    lines.push("", "Would you like to check another material category, or hear which services use this?");
  } else {
    lines.push("We haven't published specific brand names under this category on the website yet. If you'd like to confirm availability, our team will gladly help.");
  }
  return {
    reply: lines.join("\n"),
    links: [{ label: `View ${material.name}`, href: `/materials/${material.slug}` }]
  };
}

function matchGreeting(q) {
  if (/\bgood\s+morning\b/.test(q)) return "Good morning!";
  if (/\bgood\s+afternoon\b/.test(q)) return "Good afternoon!";
  if (/\bgood\s+evening\b/.test(q)) return "Good evening!";
  if (/\bvanakkam\b/.test(q)) return "Vanakkam!";
  if (/\bnamaste\b/.test(q)) return "Namaste!";
  if (/^(hi|hello|hey|hai|hii|helo)\b/.test(q)) return "Hello!";
  return null;
}

export function answerWebsiteQuestion(db, rawQuestion, rawHistory = []) {
  const ctx = getWebsiteContext(db);
  const c = ctx.company;
  const q = normalize(rawQuestion);
  const history = sanitizeHistory(rawHistory);
  const mem = extractContext(history, ctx);
  const phones = phoneLine(c);

  if (!q) {
    return {
      reply: `Hello! Welcome to **${c.name}**. How can I help you today? Feel free to tell me about the project or question you have in mind.`,
      links: [
        { label: "Services", href: "/services" },
        { label: "Materials", href: "/materials" }
      ]
    };
  }

  // 1. Thank you / farewell
  if (/^(thanks|thank you|thank u|ok thanks|great thanks|bye|goodbye|see you)\b/.test(q)) {
    return {
      reply: `You're very welcome! Thank you for reaching out to **${c.name}**.\nIf any more questions come up while planning your project, I'm right here — or you can reach our team anytime${phones ? ` at **${phones}**` : ""}.`,
      links: [{ label: "Contact", href: "/contact" }]
    };
  }

  // 2. Friendly small talk / greetings (including "hi how are you", "good morning", etc.)
  const greetWord = matchGreeting(q);
  const isPureGreeting = Boolean(greetWord) && q.split(" ").length <= 5;
  if (isPureGreeting || /\bhow are you\b/.test(q)) {
    const salutation = greetWord || "Hello!";
    return {
      reply: `${salutation} Welcome to **${c.name}**. I'm glad you're here!\n\nAre you exploring a **new home construction**, a **renovation**, or a specific work like **painting, electrical, plumbing, or interiors**? Tell me a little about what you're planning and I'll be happy to guide you.`,
      links: [
        { label: "Explore Services", href: "/services" },
        { label: "Browse Materials", href: "/materials" }
      ]
    };
  }

  // 3. Bare area reply when the bot just asked about square feet (e.g. "1200" or "around 1500")
  const bareNumMatch = q.match(/^(?:around|about|approx|approximately|maybe)?\s*(\d{2,6}(?:\.\d+)?)\s*$/);
  const explicitSqftMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:sq\.?\s*ft\.?|sqft|sft|square\s*feet|square\s*foot)\b/);
  const sqftValue = explicitSqftMatch
    ? Number(explicitSqftMatch[1])
    : (mem.lastBotAskedArea && bareNumMatch ? Number(bareNumMatch[1]) : null);

  if (sqftValue && Number.isFinite(sqftValue) && sqftValue > 0 && sqftValue <= 10000000) {
    const total = sqftValue * RATE_PER_SQFT;
    const contextNote = mem.mentionedProjectType ? ` for your **${mem.mentionedProjectType}**` : "";
    return {
      reply: `Based on our website rate of **${formatINR(RATE_PER_SQFT)} per sq. ft.**, the estimated construction cost${contextNote} for **${sqftValue.toLocaleString("en-IN")} sq. ft.** comes to:\n\n**${formatINR(total)}** *(${sqftValue.toLocaleString("en-IN")} × ${formatINR(RATE_PER_SQFT)})*\n\nKeep in mind this is a quick estimate — exact requirements like finishes, doors, tiles, or interiors can be discussed directly with our team.\n\nWould you like to look through the **materials and brands** we use, or try a different area?`,
      links: [
        { label: "Cost Calculator", href: "/contact" },
        { label: "View Materials", href: "/materials" }
      ]
    };
  }

  // 4. Explicit Anchor check (removed from Electrical)
  if (q.includes("anchor")) {
    const elec = ctx.materials.find(m => m.slug === "electrical");
    const hasAnchor = elec?.brands.some(b => normalize(b.name).includes("anchor"));
    if (!hasAnchor && elec) {
      return {
        reply: `We don't use **Anchor** — it isn't listed on our website under Electrical.\nInstead, our listed Electrical brands are: **${elec.brands.map(b => b.name).join(", ")}**.\n\nWould you like to know about our other material categories as well?`,
        links: [{ label: "Electrical Brands", href: "/materials/electrical" }]
      };
    }
  }

  // 5. Construction process / how it works / steps / stages
  if (/\b(process|steps|stages|how\s+do\s+you\s+build|how\s+it\s+works|workflow|procedure|start\s+to\s+finish|turnkey)\b/.test(q)) {
    return {
      reply: `Here is how a construction project typically flows across the services we offer at **${c.name}**:\n\n1. **Requirement Discussion & Planning** — Share your plot/space details, requirements, and preferred style with our team.\n2. **Civil Contract & Structure** — Foundation and structural work using quality materials like Cement, Steel, and Sand.\n3. **Plumbing & Electrical Work** — Concealed PVC piping, sanitary readiness, and electrical wiring/fixtures.\n4. **Doors, UPVC, WPC & Tiles** — Main Door, WPC toilet doors, UPVC windows, and floor/wall tiles.\n5. **Painting Work** — Full putty work with Asian Paints premium emulsion.\n6. **Interior Work** — Customized full interior work as per customer satisfaction.\n\n*(For exact timelines and site-specific steps, our team will walk you through the plan directly.)*\n\nWhich stage or service are you most interested in right now?`,
      links: [
        { label: "View Services", href: "/services" },
        { label: "Materials & Brands", href: "/materials" }
      ]
    };
  }

  // 6. Follow-up handling: user answers "yes" / "tell me more" / "more details" / "what brands?" based on context
  if (/^(yes|yeah|yep|sure|okay|ok|please|tell me more|more|more details|details|what brands|which brands|brands)\b/.test(q) && q.split(" ").length <= 4) {
    if (mem.lastMaterial) {
      return buildMaterialReply(mem.lastMaterial, "Sure — here's a closer look:");
    }
    if (mem.lastService) {
      return buildServiceReply(mem.lastService, ctx.materials, "Of course! Here are the details:");
    }
    if (mem.lastBotAskedArea) {
      return {
        reply: `Whenever you're ready, just share your approximate built-up area (for example, *1,200 sq. ft.*) and I'll calculate an estimate using our **${formatINR(RATE_PER_SQFT)} per sq. ft.** rate.`,
        links: [{ label: "Cost Calculator", href: "/contact" }]
      };
    }
  }

  // 7. Customer shares project type / requirement (without asking price yet)
  const reqMatch = q.match(/\b(new home|new house|villa|independent house|building|renovation|remodel|2bhk|3bhk|1bhk|duplex)\b/);
  const askingPrice = /\b(price|pricing|cost|rate|budget|charge|estimate|calculator|how much|sq\.?\s*ft|sqft|sft|square\s*feet)\b/.test(q);
  if (reqMatch && !askingPrice && !/\b(civil|paint|electr|plumb|interior|brand|material|order|contact)\b/.test(q)) {
    const projectLabel = reqMatch[1];
    return {
      reply: `That sounds exciting — planning a **${projectLabel}** is a big step! At **${c.name}**, we handle **Civil Contract, Plumbing Work, Electrical Work, Painting Work, and Interior Work**.\n\nTo give you the most helpful information first: are you mainly looking to understand **what materials and brands we use**, our **step-by-step process**, or an approximate **built-up area cost**?`,
      links: [
        { label: "Our Services", href: "/services" },
        { label: "Materials & Brands", href: "/materials" }
      ]
    };
  }

  // 8. Pricing / cost questions — understand requirements first, explain ₹2,500/sq. ft. clearly without pushing orders
  if (askingPrice) {
    if (mem.mentionedProjectType) {
      return {
        reply: `For your **${mem.mentionedProjectType}**, our construction rate listed on the website is **${formatINR(RATE_PER_SQFT)} per sq. ft.**\n\nWhat is your approximate built-up area in **square feet**? If you share it here (like *1,200 sq. ft.*), I can calculate a quick estimate for you right away.`,
        links: [{ label: "Cost Calculator", href: "/contact" }]
      };
    }
    return {
      reply: `Our construction rate on the website is **${formatINR(RATE_PER_SQFT)} per sq. ft.**\n\nSo I can give you a more useful estimate, could you share a little about **what you're planning** (for example, a new home, renovation, painting, or interiors) and your approximate **built-up area in sq. ft.**?`,
      links: [{ label: "Open Cost Calculator", href: "/contact" }]
    };
  }

  // 9. Order / booking / quote guidance (only when customer asks)
  if (/\b(order|book|quote|quotation|how to apply|start\s+a?\s*project|hire)\b/.test(q)) {
    return {
      reply: `Whenever you're ready, you can submit your requirements on our **Orders** page — just include your name, phone number, project location, the service you need, and any size or requirement details. Our team will review it and reach out to you.\n${phones ? `\nPrefer talking directly? You can call us at **${phones}**.` : ""}`,
      links: [
        { label: "Orders page", href: "/orders" },
        { label: "Contact details", href: "/contact" }
      ]
    };
  }

  // 10. Specific service match
  for (const svc of ctx.services) {
    const titleNorm = normalize(svc.title);
    const syns = SERVICE_SYNONYMS[svc.slug] || [];
    if ((titleNorm && q.includes(titleNorm)) || syns.some(s => q.includes(s))) {
      return buildServiceReply(svc, ctx.materials);
    }
  }

  // 11. Specific brand match across all materials
  const matchedBrands = [];
  for (const mat of ctx.materials) {
    for (const brand of mat.brands) {
      const bNorm = normalize(brand.name);
      if (bNorm.length >= 3 && q.includes(bNorm)) {
        matchedBrands.push({ material: mat, brand });
      }
    }
  }
  if (matchedBrands.length) {
    const lines = matchedBrands.map(({ material, brand }) => {
      const extra = brand.description ? ` — ${brand.description}` : "";
      const detail = brand.details ? ` (${brand.details.replace(/\n+/g, ", ")})` : "";
      return `• **${brand.name}** under **${material.name}**${extra}${detail}`;
    });
    const links = [...new Map(matchedBrands.map(x => [x.material.slug, { label: `View ${x.material.name}`, href: `/materials/${x.material.slug}` }])).values()];
    return {
      reply: `Yes! Here's what we list on our website:\n${lines.join("\n")}\n\nIs there another brand or material you'd like to compare?`,
      links
    };
  }

  // 12. General Steel / Jindal check
  if (/\bsteel\b/.test(q) || /\bjindal\b/.test(q)) {
    const steelMats = ctx.materials.filter(m => m.slug === "steel" || m.slug === "ss-steel");
    if (steelMats.length) {
      const lines = steelMats.map(m => {
        const bNames = m.brands.map(b => b.name).join(", ");
        return `• **${m.name}**: ${bNames || m.description || "Listed on our Materials page"}`;
      });
      return {
        reply: `Here is what we list for Steel:\n${lines.join("\n")}\n\nLet me know if you'd like to check any other structural materials like Cement or Sand.`,
        links: steelMats.map(m => ({ label: `View ${m.name}`, href: `/materials/${m.slug}` }))
      };
    }
  }

  // 13. Specific material match
  for (const mat of ctx.materials) {
    const nameNorm = normalize(mat.name);
    const syns = MATERIAL_SYNONYMS[mat.slug] || [];
    if ((nameNorm && nameNorm.length >= 3 && q.includes(nameNorm)) || syns.some(s => q.includes(s))) {
      return buildMaterialReply(mat);
    }
  }

  // 14. All services overview
  if (/\b(service|services|offer|what\s+do\s+you\s+do|help\s+with)\b/.test(q)) {
    if (!ctx.services.length) {
      return {
        reply: `We haven't listed specific services on the website yet. Feel free to reach out to our team directly and we'll happily explain how we can help.`,
        links: [{ label: "Contact", href: "/contact" }]
      };
    }
    const list = ctx.services.map(s => `• **${s.title}**`).join("\n");
    return {
      reply: `At **${c.name}**, we offer:\n${list}\n\nWhich of these matches what you're planning? I can share the materials and brands we use for each one.`,
      links: ctx.services.map(s => ({ label: s.title, href: `/services/${s.slug}` }))
    };
  }

  // 15. All materials / brands overview
  if (/\b(material|materials|brand|brands|product|products|supply|supplies)\b/.test(q)) {
    if (!ctx.materials.length) {
      return {
        reply: `No material categories are currently listed on the website. Please check with our team directly for details.`,
        links: [{ label: "Contact", href: "/contact" }]
      };
    }
    const lines = ctx.materials.map(m => {
      const bNames = m.brands.map(b => b.name).join(", ");
      return bNames ? `• **${m.name}**: ${bNames}` : `• **${m.name}**`;
    });
    return {
      reply: `Here are the material categories and brands listed on our website:\n${lines.join("\n")}\n\nWould you like more details about any particular category?`,
      links: [{ label: "Browse Materials", href: "/materials" }]
    };
  }

  // 16. Projects
  if (/\b(project|projects|portfolio|completed|gallery|photo|photos|work\s+done|sample)\b/.test(q)) {
    if (!ctx.projects.length) {
      return {
        reply: `We haven't uploaded project photos to the Projects page yet, so I don't want to guess any details. If you'd like to see our past work, our team will be glad to share it with you directly.\n${phones ? `\nYou can reach us at **${phones}**${c.email ? ` or **${c.email}**` : ""}.` : ""}`,
        links: [
          { label: "Projects page", href: "/projects" },
          { label: "Contact", href: "/contact" }
        ]
      };
    }
    const lines = ctx.projects.slice(0, 8).map(p => `• **${p.title}** (${p.category}) — ${p.description}`);
    return {
      reply: `Here are the projects currently showcased on our website:\n${lines.join("\n")}\n\nWould you like to know about the services or materials we use for similar work?`,
      links: [{ label: "View Projects", href: "/projects" }]
    };
  }

  // 17. Reviews & ratings
  if (/\b(review|reviews|rating|ratings|star|stars|testimonial|feedback|google)\b/.test(q)) {
    const hasRating = ctx.reviewSettings?.google_rating !== null && ctx.reviewSettings?.google_rating !== undefined;
    const count = ctx.reviewSettings?.total_review_count ?? (ctx.reviews.length || null);
    if (hasRating || ctx.reviews.length) {
      const avg = hasRating
        ? Number(ctx.reviewSettings.google_rating).toFixed(1)
        : (ctx.reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / ctx.reviews.length).toFixed(1);
      return {
        reply: `Our About page shows a **${avg} / 5** rating${count ? ` based on **${count}** ${Number(count) === 1 ? "review" : "reviews"}` : ""}. You can read the published customer feedback there anytime.`,
        links: [{ label: "Google Reviews", href: "/about#reviews" }]
      };
    }
    return {
      reply: `We haven't published Google ratings or customer reviews on the website yet. You can visit our About page to check for future updates, or reach out to our team if you'd like to speak with us directly.`,
      links: [
        { label: "About & Reviews", href: "/about#reviews" },
        { label: "Contact", href: "/contact" }
      ]
    };
  }

  // 18. Contact / location / navigation
  if (/\b(contact|phone|number|call|mobile|email|mail|address|location|office|map|where|reach|direction|directions|navigate|page|pages|menu|website)\b/.test(q)) {
    return {
      reply: `I'd be happy to help you reach us or find your way around the website!\n\n${contactBlock(c)}\n\nLet me know which page or topic you'd like to visit — **Services, Materials, Projects, About (Reviews), Map, Contact,** or **Orders**.`,
      links: [
        { label: "Contact", href: "/contact" },
        { label: "Open Map", href: "/map" },
        { label: "Services", href: "/services" }
      ]
    };
  }

  // 19. About / company info
  if (/\b(about|company|who are you|sri sai laxmi|ssl|tagline)\b/.test(q)) {
    return {
      reply: `**${c.name}**${c.tagline ? ` — ${c.tagline}` : ""}\nWe work across ${ctx.services.map(s => s.title).join(", ") || "residential construction and related services"}, using well-known brands listed on our Materials page.\n\nWhat kind of project are you considering? I'd be glad to walk you through the options.`,
      links: [
        { label: "Services", href: "/services" },
        { label: "Materials", href: "/materials" }
      ]
    };
  }

  // 20. Friendly, honest fallback connecting customer with the company
  return {
    reply: `I want to be honest — I don't have that exact information on the **${c.name}** website, so I wouldn't want to guess.\n\nOur team would be glad to help you personally:\n${contactBlock(c)}\n\nIn the meantime, feel free to ask me about our **services, materials & brands, construction process, projects,** or **cost estimation**.`,
    links: [
      { label: "Contact our team", href: "/contact" },
      { label: "Explore Services", href: "/services" }
    ]
  };
}
