import { VercelRequest, VercelResponse } from '@vercel/node';

const firebaseConfig = {
  projectId: "gen-lang-client-0480166612",
  apiKey: "AIzaSyD-OXJWKbcGkonKqvFtKfvgHxNQxLfsGCk",
  firestoreDatabaseId: "ai-studio-4bf2f3e8-c4c1-46a4-b89d-ff92002e9be3"
};

function parseFirestoreField(field: any): any {
  if (!field) return null;
  if ('stringValue' in field) return field.stringValue;
  if ('integerValue' in field) return parseInt(field.integerValue, 10);
  if ('doubleValue' in field) return parseFloat(field.doubleValue);
  if ('booleanValue' in field) return field.booleanValue;
  if ('nullValue' in field) return null;
  if ('timestampValue' in field) return field.timestampValue;
  if ('arrayValue' in field) return (field.arrayValue.values || []).map(parseFirestoreField);
  if ('mapValue' in field) {
    const obj: any = {};
    const fields = field.mapValue.fields || {};
    for (const k of Object.keys(fields)) {
      obj[k] = parseFirestoreField(fields[k]);
    }
    return obj;
  }
  return null;
}

function parseFirestoreDoc(doc: any): any {
  const fields = doc.fields || {};
  const obj: any = { id: doc.name.split('/').pop() };
  for (const k of Object.keys(fields)) {
    obj[k] = parseFirestoreField(fields[k]);
  }
  return obj;
}

async function queryFirestoreBySlug(collectionId: string, slug: string, projectId: string, dbId: string, apiKey: string) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery?key=${apiKey}`;
  const body = {
    structuredQuery: {
      from: [{ collectionId }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            {
              fieldFilter: {
                field: { fieldPath: 'slug' },
                op: 'EQUAL',
                value: { stringValue: slug }
              }
            },
            {
              fieldFilter: {
                field: { fieldPath: 'isActive' },
                op: 'EQUAL',
                value: { booleanValue: true }
              }
            }
          ]
        }
      },
      limit: 1
    }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    throw new Error(`Firestore query failed: ${res.status} ${res.statusText}`);
  }

  const results = await res.json();
  for (const row of results) {
    if (row.document) {
      return parseFirestoreDoc(row.document);
    }
  }
  return null;
}

async function queryCategoryBySlug(slug: string, projectId: string, dbId: string, apiKey: string) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery?key=${apiKey}`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'categories' }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            {
              fieldFilter: {
                field: { fieldPath: 'slug' },
                op: 'EQUAL',
                value: { stringValue: slug }
              }
            },
            {
              fieldFilter: {
                field: { fieldPath: 'isActive' },
                op: 'EQUAL',
                value: { booleanValue: true }
              }
            }
          ]
        }
      },
      limit: 1
    }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    throw new Error(`Firestore query failed: ${res.status} ${res.statusText}`);
  }

  const results = await res.json();
  for (const row of results) {
    if (row.document) {
      return parseFirestoreDoc(row.document);
    }
  }
  return null;
}

async function fetchPostById(id: string, projectId: string, dbId: string, apiKey: string) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/posts/${id}?key=${apiKey}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`Firestore get failed: ${res.status}`);
  }
  const doc = await res.json();
  return parseFirestoreDoc(doc);
}

async function queryPostsByCategory(catSlug: string, projectId: string, dbId: string, apiKey: string) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery?key=${apiKey}`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'posts' }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            {
              fieldFilter: {
                field: { fieldPath: 'category' },
                op: 'EQUAL',
                value: { stringValue: catSlug }
              }
            },
            {
              fieldFilter: {
                field: { fieldPath: 'isActive' },
                op: 'EQUAL',
                value: { booleanValue: true }
              }
            }
          ]
        }
      },
      orderBy: [
        {
          field: { fieldPath: 'createdAt' },
          direction: 'DESCENDING'
        }
      ],
      limit: 50
    }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    return [];
  }

  const results = await res.json();
  const posts = [];
  for (const row of results) {
    if (row.document) {
      posts.push(parseFirestoreDoc(row.document));
    }
  }
  return posts;
}

function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripHtml(html: string, maxLength?: number): string {
  if (!html) return '';
  let text = String(html)
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|ul|ol)>/gi, ' ')
    .replace(/<[^>]*>?/gm, '');
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#([0-9]+);/gi, (_, dec) => {
      try { return String.fromCodePoint(parseInt(dec, 10)); } catch { return ''; }
    })
    .replace(/&amp;/gi, '&');

  text = text
    .replace(/[\u200B\u200C\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ');

  text = text.replace(/\s+/g, ' ').trim();

  if (maxLength && text.length > maxLength) {
    const limit = maxLength - 1;
    let cut = text.slice(0, limit);
    const lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > 0) {
      cut = cut.slice(0, lastSpace);
    }
    text = cut + '…';
  }

  return text;
}

function sanitizeHtml(html: string): string {
  if (!html) return '';
  let s = String(html);
  s = s.replace(/<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  s = s.replace(/<\/?(script|style|iframe|object|embed)\b[^>]*\/?>/gi, '');
  s = s.replace(/([\s/])on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
  s = s.replace(/(href|src|formaction|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  s = s.replace(/(href|src|formaction|xlink:href)\s*=\s*javascript:[^\s>]+/gi, '$1="#"');
  if (s.length > 20000) {
    s = s.slice(0, 20000);
  }
  return s;
}

function buildPageTitle(title: string, company: string, location: string): string {
  let T = title ? String(title).trim() : 'Opportunity';
  if (!T) T = 'Opportunity';
  if (T === T.toUpperCase() && /[A-Z]/.test(T)) {
    T = T.toLowerCase().replace(/(^|\s)\S/g, l => l.toUpperCase());
  }

  let L = location ? String(location).trim() : '';
  if (L.toLowerCase() === 'nationwide') {
    L = 'Nigeria';
  }

  const hasComp = Boolean(company && String(company).trim() !== '' && company !== 'Featured Employer');
  const comp = hasComp ? String(company).trim() : '';
  const hasLoc = L !== '';
  const isRemote = L.toLowerCase() === 'remote';

  let fullTitle = '';
  if (hasComp && hasLoc) {
    fullTitle = `${T} at ${comp}, ${L} | Hub & Jobs`;
  } else if (hasLoc) {
    if (isRemote) {
      fullTitle = `${T} (Remote) | Hub & Jobs`;
    } else {
      fullTitle = `${T}, ${L} | Hub & Jobs`;
    }
  } else if (hasComp) {
    fullTitle = `${T} at ${comp} | Hub & Jobs`;
  } else {
    fullTitle = `${T} | Hub & Jobs`;
  }

  if (fullTitle.length > 65) {
    fullTitle = `${T} | Hub & Jobs`;
  }

  if (fullTitle.length > 65) {
    const suffix = ' | Hub & Jobs';
    const availableForT = 65 - suffix.length - 1;
    if (availableForT > 0 && T.length > availableForT) {
      let cut = T.slice(0, availableForT);
      const lastSpace = cut.lastIndexOf(' ');
      if (lastSpace > 0) {
        cut = cut.slice(0, lastSpace);
      }
      T = cut + '…';
    } else {
      T = T.slice(0, Math.max(0, 65 - suffix.length));
    }
    fullTitle = `${T}${suffix}`;
  }

  return fullTitle;
}

function buildPostDescription(
  rawDesc: string,
  location?: string,
  jobType?: string,
  salary?: string
): string {
  const factItems: string[] = [];
  const locRaw = location ? String(location).trim() : '';
  if (locRaw) {
    factItems.push(`Location: ${locRaw}`);
  }
  const jtRaw = jobType ? String(jobType).trim() : '';
  if (jtRaw) {
    factItems.push(`Job Type: ${jtRaw}`);
  }
  const salRaw = salary ? String(salary).trim() : '';
  if (salRaw) {
    const isStandardSalary = /\d|negotiable|competitive|attractive/i.test(salRaw);
    if (isStandardSalary) {
      factItems.push(`Salary: ${salRaw}`);
    } else {
      factItems.push(salRaw);
    }
  }

  const facts = factItems.join(' | ');
  const text = stripHtml(rawDesc || '');

  let description = '';
  if (facts && text) {
    description = `${facts} | ${text}`;
  } else if (facts) {
    description = facts;
  } else if (text) {
    description = text;
  }

  if (description.length > 175) {
    const limit = 175 - 1;
    let cut = description.slice(0, limit);
    const lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > 0) {
      cut = cut.slice(0, lastSpace);
    }
    description = cut + '…';
  }

  return description;
}

function buildCategoryTitle(name?: string, slug?: string): string {
  const raw = (name || '').trim();
  if (!raw) {
    return `${slug?.toUpperCase() || 'Category'} | Hub & Jobs`;
  }
  const hasOpportunities = /\bopportunit(y|ies)\b/i.test(raw);
  const hasNigeria = /\bin nigeria\b/i.test(raw);
  if (hasOpportunities && hasNigeria) {
    return `${raw} | Hub & Jobs`;
  }
  if (hasOpportunities) {
    return `${raw} in Nigeria | Hub & Jobs`;
  }
  if (hasNigeria) {
    return `${raw} Opportunities | Hub & Jobs`;
  }
  return `${raw} Opportunities in Nigeria | Hub & Jobs`;
}

function buildNotFoundHtml(html: string): string {
  let out = html.replace(/<meta\b[^>]*\bname=["']robots["'][^>]*>/gi, '');
  out = out.replace('</head>', () => '  <meta name="robots" content="noindex, nofollow" />\n</head>');
  return out;
}

function isUnpublishedDoc(doc: any): boolean {
  return Boolean(
    !doc ||
    doc.isActive === false ||
    doc.status === 'draft' ||
    doc.status === 'unpublished' ||
    doc.published === false
  );
}

const STATIC_PAGES: Record<string, { title: string; description: string }> = {
  '/about': {
    title: 'About Us | Hub & Jobs',
    description: "Learn about Hub & Jobs, Nigeria's leading career and opportunity portal."
  },
  '/contact': {
    title: 'Contact Us | Hub & Jobs',
    description: 'Get in touch with the Hub & Jobs team for support, inquiries, or partnerships.'
  },
  '/jobs': {
    get title() {
      return `Latest Jobs in Nigeria (${new Date().getFullYear()}) | Hub & Jobs`;
    },
    description: 'Browse and apply for the latest job openings across Lagos, Abuja, Port Harcourt and remote locations in Nigeria.'
  },
  '/blog': {
    title: 'Career Advice, Job Search Tips & Guides | Hub & Jobs',
    description: 'Explore expert career advice, CV writing tips, interview guides, and scholarship application tips in Nigeria.'
  },
  '/courses': {
    title: 'Free Online Courses & Certifications | Hub & Jobs',
    description: 'Discover free online courses, digital skills training, and certificate programs for learners in Nigeria.'
  },
  '/remote-jobs': {
    title: 'Remote Jobs in Nigeria | Work From Home | Hub & Jobs',
    description: 'Find verified remote jobs and work-from-home opportunities open to candidates in Nigeria across tech, writing, support, and more.'
  },
  '/cv-builder': {
    title: 'Free Online CV Builder | Hub & Jobs',
    description: 'Design a clean, ATS-friendly CV online with guided sections, instant preview, and fast PDF download on Hub & Jobs.'
  },
  '/documents': {
    title: 'Professional CV & Cover Letter Builder | Hub & Jobs',
    description: 'Create professional ATS-friendly CVs, business plans, proposals, and application bundles in minutes.'
  },
  '/documents/cv': {
    title: 'Online CV Builder | Create a Professional CV | Hub & Jobs',
    description: 'Build a professional, ATS-friendly CV online in minutes, preview it and download it as a PDF.'
  },
  '/privacy-policy': {
    title: 'Privacy Policy | Hub & Jobs',
    description: 'Read our privacy policy to understand how we protect your data.'
  },
  '/disclaimer': {
    title: 'Disclaimer | Hub & Jobs',
    description: 'Read the disclaimer for Hub & Jobs regarding job listings and opportunities.'
  }
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).send('Method not allowed');
  }

  const type = req.query.type as string;
  const slug = req.query.slug as string;

  const host = (req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000') as string;
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const indexUrl = `${protocol}://${host}/index.html`;

  let indexHtml = '';
  const controller1 = new AbortController();
  const timeout1 = setTimeout(() => controller1.abort(), 5000);
  try {
    const indexRes = await fetch(indexUrl, { signal: controller1.signal });
    clearTimeout(timeout1);
    if (indexRes.ok) {
      indexHtml = await indexRes.text();
    }
  } catch (err) {
    clearTimeout(timeout1);
  }

  if (!indexHtml) {
    const controller2 = new AbortController();
    const timeout2 = setTimeout(() => controller2.abort(), 5000);
    try {
      const fallbackRes = await fetch('https://www.hubandjobs.com/index.html', { signal: controller2.signal });
      clearTimeout(timeout2);
      if (fallbackRes.ok) {
        indexHtml = await fallbackRes.text();
      }
    } catch (err) {
      clearTimeout(timeout2);
    }
  }

  if (!indexHtml) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '5');
    return res.status(503).send(`<!doctype html><html><head><meta http-equiv="refresh" content="3"><title>Hub & Jobs</title></head><body>Hub & Jobs is loading, please wait...</body></html>`);
  }

  try {
    if (type === 'static') {
      let staticPath = (req.query.path as string) || '';
      if (staticPath && !staticPath.startsWith('/')) staticPath = '/' + staticPath;
      if (staticPath.length > 1 && staticPath.endsWith('/')) staticPath = staticPath.slice(0, -1);

      const staticMeta = STATIC_PAGES[staticPath];
      if (!staticMeta) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(indexHtml);
      }

      const title = staticMeta.title;
      const description = staticMeta.description;
      const image = 'https://www.hubandjobs.com/og-image.jpg';
      const canonicalUrl = `https://www.hubandjobs.com${staticPath}`;

      const escapedTitle = escapeHtml(title);
      const escapedDesc = escapeHtml(description);
      const escapedImage = escapeHtml(image);
      const escapedCanonical = escapeHtml(canonicalUrl);

      let html = indexHtml;

      // Remove existing title, meta, canonical, og, twitter tags
      html = html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '');
      html = html.replace(/<meta\b[^>]*\b(?:name|property)=["'](?:description|robots|og:[^"']+|twitter:[^"']+|og:image:[^"']+)["'][^>]*>/gi, '');
      html = html.replace(/<link\s+rel=["']canonical["'][^>]*\/?>/gi, '');

      const seoTags = `
  <title>${escapedTitle}</title>
  <meta name="description" content="${escapedDesc}" />
  <meta name="robots" content="index,follow,max-image-preview:large" />
  <link rel="canonical" href="${escapedCanonical}" />
  <meta property="og:title" content="${escapedTitle}" />
  <meta property="og:description" content="${escapedDesc}" />
  <meta property="og:url" content="${escapedCanonical}" />
  <meta property="og:type" content="website" />
  <meta property="og:image" content="${escapedImage}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapedTitle}" />
  <meta name="twitter:description" content="${escapedDesc}" />
  <meta name="twitter:image" content="${escapedImage}" />
</head>`;

      html = html.replace('</head>', () => seoTags);

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      return res.status(200).send(html);
    }

    const { projectId, apiKey, firestoreDatabaseId } = firebaseConfig;
    const dbId = firestoreDatabaseId || '(default)';

    if (!type) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(indexHtml);
    }

    let docData: any = null;
    let path = '';

    if (type === 'post') {
      if (!slug) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(indexHtml);
      }
      docData = await queryFirestoreBySlug('posts', slug, projectId, dbId, apiKey);
      path = `/post/${slug}`;
    } else if (type === 'category') {
      if (!slug) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(indexHtml);
      }
      docData = await queryCategoryBySlug(slug, projectId, dbId, apiKey);
      path = `/category/${slug}`;
    } else if (type === 'job') {
      const jobId = req.query.id as string;
      if (!jobId) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(indexHtml);
      }
      docData = await fetchPostById(jobId, projectId, dbId, apiKey);
      if (isUnpublishedDoc(docData)) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        return res.status(404).send(buildNotFoundHtml(indexHtml));
      }
      if (docData.slug && String(docData.slug).trim() !== '') {
        res.setHeader('Location', `https://www.hubandjobs.com/post/${docData.slug}`);
        res.setHeader('Cache-Control', 'public, s-maxage=3600');
        return res.status(301).send('');
      }
      path = `/jobs/${jobId}`;
    }

    if (isUnpublishedDoc(docData)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (type === 'post' || type === 'category' || type === 'job') {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        return res.status(404).send(buildNotFoundHtml(indexHtml));
      }
      return res.status(200).send(indexHtml);
    }

    let catPosts: any[] = [];
    if (type === 'category') {
      try {
        catPosts = await queryPostsByCategory(slug, projectId, dbId, apiKey);
      } catch (e) {
        catPosts = [];
      }
    }

    let dataScriptTag = '';
    try {
      let hjData: any = null;
      if (type === 'post' || type === 'job') {
        hjData = { kind: 'post', post: docData };
      } else if (type === 'category') {
        hjData = { kind: 'category', category: docData, posts: catPosts };
      }
      if (hjData) {
        let safeJson = JSON.stringify(hjData);
        if (apiKey) {
          safeJson = safeJson.split(apiKey).join('');
        }
        safeJson = safeJson.replace(/</g, '\\u003c');
        dataScriptTag = `\n  <script id="hj-data" type="application/json">${safeJson}</script>`;
      }
    } catch (dataErr) {
      console.error("Data script generation failed:", dataErr);
      dataScriptTag = '';
    }

    let title = '';
    let description = '';
    let image = 'https://www.hubandjobs.com/og-image.jpg';

    if (type === 'post' || type === 'job') {
      const company = docData.company || docData.companyName || docData.employer || docData.organizationName || docData.recruiterCompany || '';
      const location = docData.location || '';
      const rawJobType = docData.jobType || docData.type || '';
      title = buildPageTitle(docData.title || '', company, location);

      const rawDesc = docData.description || docData.title || '';
      description = buildPostDescription(rawDesc, docData.location, rawJobType, docData.salary) || 'Read details on Hub & Jobs.';
    } else if (type === 'category') {
      const catName = String(docData.name || slug || '').trim();
      title = buildCategoryTitle(docData.name, slug);
      const hasOppWord = /\bopportunit(y|ies)\b/i.test(catName);
      description = docData.description
        ? stripHtml(docData.description, 155)
        : hasOppWord
          ? `Explore latest ${catName}, jobs, and updates in Nigeria on Hub & Jobs.`
          : `Explore latest ${catName} opportunities, jobs, and updates in Nigeria on Hub & Jobs.`;
    }

    const candidateImage = docData.thumbnail || docData.ogImage || docData.image || '';
    if (typeof candidateImage === 'string' && candidateImage.startsWith('https://')) {
      image = candidateImage;
    }

    const isDefaultImage = image === 'https://www.hubandjobs.com/og-image.jpg';

    const escapedTitle = escapeHtml(title);
    const escapedDesc = escapeHtml(description);
    const escapedImage = escapeHtml(image);
    const escapedCanonical = escapeHtml(`https://www.hubandjobs.com${path}`);

    let html = indexHtml;

    // Remove existing title, meta, canonical, og, twitter tags
    html = html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '');
    html = html.replace(/<meta\b[^>]*\b(?:name|property)=["'](?:description|robots|og:[^"']+|twitter:[^"']+|og:image:[^"']+)["'][^>]*>/gi, '');
    html = html.replace(/<link\s+rel=["']canonical["'][^>]*\/?>/gi, '');

    const seoTags = `
  <title>${escapedTitle}</title>
  <meta name="description" content="${escapedDesc}" />
  <meta name="robots" content="index,follow,max-image-preview:large" />
  <link rel="canonical" href="${escapedCanonical}" />
  <meta property="og:title" content="${escapedTitle}" />
  <meta property="og:description" content="${escapedDesc}" />
  <meta property="og:url" content="${escapedCanonical}" />
  <meta property="og:type" content="website" />
  <meta property="og:image" content="${escapedImage}" />
  ${isDefaultImage ? '<meta property="og:image:width" content="1200" />\n  <meta property="og:image:height" content="630" />' : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapedTitle}" />
  <meta name="twitter:description" content="${escapedDesc}" />
  <meta name="twitter:image" content="${escapedImage}" />${dataScriptTag}
</head>`;

    html = html.replace('</head>', () => seoTags);

    // Inject crawler-visible content between <!--hj-static-start--> and <!--hj-static-end-->
    let contentHtml = '';
    try {
      const BLOG_CATEGORY_LABELS: Record<string, string> = {
        'how-to': 'How-to guides',
        'grants-news': 'Grants & scholarships news',
        'career-development': 'Career development',
        'news': 'News'
      };

      const formatPostDate = (val: any): string => {
        if (!val) return '';
        try {
          const d = new Date(val);
          if (isNaN(d.getTime())) return '';
          return d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
          });
        } catch {
          return '';
        }
      };

      let innerHtml = '';
      if ((type === 'post' || type === 'job') && docData) {
        const postTitle = escapeHtml(docData.title || '');
        const isBlog = docData.postType === 'blog';

        const metaParts: string[] = [];
        if (isBlog) {
          const rawBlogCat = String(docData.blogCategory || '').trim();
          const blogCatLabel = BLOG_CATEGORY_LABELS[rawBlogCat] || rawBlogCat;
          if (blogCatLabel) metaParts.push(escapeHtml(blogCatLabel));
          const formattedDate = formatPostDate(docData.createdAt || docData.publishedAt || docData.date);
          if (formattedDate) metaParts.push(escapeHtml(formattedDate));
        } else {
          const company = String(docData.company || docData.companyName || docData.employer || docData.organizationName || docData.recruiterCompany || '').trim();
          const location = String(docData.location || '').trim();
          const rawJobType = String(docData.jobType || docData.type || '').trim();
          const salary = String(docData.salary || '').trim();
          if (company) metaParts.push(escapeHtml(company));
          if (location) metaParts.push(escapeHtml(location));
          if (rawJobType) metaParts.push(escapeHtml(rawJobType));
          if (salary) metaParts.push(escapeHtml(salary));
        }
        const metaLine = metaParts.join(' &middot; ');

        const sanitizedDesc = sanitizeHtml(docData.description || '');
        const linksHtml = isBlog
          ? '<p style="margin-top:24px;font-size:14px"><a href="/jobs" style="color:#1E3B8B;text-decoration:underline">More opportunities</a> &middot; <a href="/blog" style="color:#1E3B8B;text-decoration:underline">More articles</a></p>'
          : '<p style="margin-top:24px;font-size:14px"><a href="/jobs" style="color:#1E3B8B;text-decoration:underline">More opportunities</a></p>';

        innerHtml = `
          <article>
            <h1 style="font-size:22px;font-weight:700;margin:0 0 8px;line-height:1.3">${postTitle}</h1>
            ${metaLine ? `<p style="font-size:13px;color:#64748B;margin:0 0 16px">${metaLine}</p>` : ''}
            <div style="font-size:15px;line-height:1.6;word-break:break-word">${sanitizedDesc}</div>
            ${linksHtml}
          </article>
        `;
      } else if (type === 'category' && docData) {
        const rawCatName = String(docData.name || slug || 'Category');
        const catName = escapeHtml(rawCatName);
        const catSentence = escapeHtml(
          docData.description
            ? stripHtml(docData.description, 155)
            : `Explore latest ${rawCatName} opportunities, jobs, and updates in Nigeria on Hub & Jobs.`
        );

        let postsListHtml = '';
        const listPosts = Array.isArray(catPosts) ? catPosts.slice(0, 50) : [];
        if (listPosts.length > 0) {
          postsListHtml = '<ul style="padding-left:20px;line-height:2">';
          for (const p of listPosts) {
            const pTitle = escapeHtml(p.title || 'Untitled');
            const pSlug = p.slug && String(p.slug).trim() !== '' ? String(p.slug).trim() : '';
            const pPath = escapeHtml(pSlug ? `/post/${encodeURIComponent(pSlug)}` : `/jobs/${encodeURIComponent(String(p.id || ''))}`);
            postsListHtml += `<li><a href="${pPath}" style="color:#1E3B8B;text-decoration:underline">${pTitle}</a></li>`;
          }
          postsListHtml += '</ul>';
        } else {
          postsListHtml = '<p style="color:#475569">No opportunities found in this category yet.</p>';
        }

        innerHtml = `
          <h1 style="font-size:22px;font-weight:700;margin:0 0 8px;line-height:1.3">${catName}</h1>
          <p style="font-size:15px;color:#475569;margin:0 0 16px;line-height:1.5">${catSentence}</p>
          ${postsListHtml}
        `;
      }

      if (innerHtml) {
        contentHtml = `<div style="min-height:100vh;background:#EEF2FF;font-family:Inter,system-ui,sans-serif;color:#0f172a"><header style="background:#1E3B8B;padding:12px 16px"><span style="color:#fff;font-size:20px;font-weight:700">Hub <span style="color:#E8B736">&amp;</span> Jobs</span></header><main style="padding:16px;max-width:430px;margin:0 auto">${innerHtml}</main></div>`;
      }
    } catch (contentErr) {
      console.error("Content block generation failed:", contentErr);
      contentHtml = '';
    }

    if (contentHtml) {
      html = html.replace(/<!--hj-static-start-->[\s\S]*?<!--hj-static-end-->/, () => contentHtml);
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).send(html);
  } catch (error: any) {
    console.error("API page SSR error:", error);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(indexHtml);
  }
}
