import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { ChevronLeft, Share2, MapPin, Briefcase, ExternalLink, MessageCircle, Mail, Copy, Check, Bookmark, Calendar, Building2 } from 'lucide-react';
import { doc, getDoc, collection, query, where, getDocs, limit, orderBy } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Post } from '../types';
import { toast } from 'sonner';
import AdUnit from '../components/AdUnit';
import { useSeo, setJsonLd } from '../lib/seo';
import { incrementViews } from '../lib/posts';
import { JobCard } from '../components/JobCard';
import { postPath } from '../lib/utils';
import { SEO } from '../components/SEO';

const s = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
const arr = (v: unknown): any[] => Array.isArray(v) ? v : [];

const safeIsoDate = (val: any): string | null => {
  if (!val) return null;
  if (typeof val?.toDate === 'function') {
    try {
      const d = val.toDate();
      return isNaN(d.getTime()) ? null : d.toISOString();
    } catch {
      return null;
    }
  }
  if (typeof val?.seconds === 'number') {
    try {
      const d = new Date(val.seconds * 1000);
      return isNaN(d.getTime()) ? null : d.toISOString();
    } catch {
      return null;
    }
  }
  if (typeof val?._seconds === 'number') {
    try {
      const d = new Date(val._seconds * 1000);
      return isNaN(d.getTime()) ? null : d.toISOString();
    } catch {
      return null;
    }
  }
  try {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d.toISOString();
  } catch {
    return null;
  }
};

const getPostTime = (p: Post) => {
  const ca = (p as any)?.createdAt;
  if (!ca) return 0;
  if (typeof ca?.toMillis === 'function') {
    try { return ca.toMillis(); } catch { return 0; }
  }
  if (typeof ca?.toDate === 'function') {
    try { return ca.toDate().getTime(); } catch { return 0; }
  }
  if (typeof ca?.seconds === 'number') {
    return ca.seconds * 1000;
  }
  if (typeof ca?._seconds === 'number') {
    return ca._seconds * 1000;
  }
  try {
    const t = new Date(ca).getTime();
    return isNaN(t) ? 0 : t;
  } catch {
    return 0;
  }
};

const BLOG_CATEGORY_LABELS: Record<string, string> = {
  'how-to': 'How-to guides',
  'grants-news': 'Grants & scholarships news',
  'career-development': 'Career development',
  'news': 'News',
};

const formatBlogDate = (val: unknown): string => {
  const iso = safeIsoDate(val);
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
};

const getTags = (postTags: any): string[] => {
  if (!postTags) return [];
  if (Array.isArray(postTags)) {
    return postTags.map((t: any) => s(t)).filter(Boolean);
  }
  if (typeof postTags === 'string') {
    return postTags.split(',').map((t: string) => t.trim()).filter(Boolean);
  }
  return [];
};

const stripHtml = (html: string): string => {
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
  return text;
};

const buildPageTitle = (title: string, company: string, location: string): string => {
  let T = s(title) || 'Opportunity';
  if (T === T.toUpperCase() && /[A-Z]/.test(T)) {
    T = T.toLowerCase().replace(/(^|\s)\S/g, l => l.toUpperCase());
  }

  let L = s(location);
  if (L.toLowerCase() === 'nationwide') {
    L = 'Nigeria';
  }

  const hasComp = Boolean(company && company !== 'Featured Employer');
  const comp = hasComp ? company : '';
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
};

const buildPostDescription = (
  rawDesc: string,
  location?: string,
  jobType?: string,
  salary?: string
): string => {
  const factItems: string[] = [];
  const locRaw = s(location);
  if (locRaw) {
    factItems.push(`Location: ${locRaw}`);
  }
  const jtRaw = s(jobType);
  if (jtRaw) {
    factItems.push(`Job Type: ${jtRaw}`);
  }
  const salRaw = s(salary);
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
};

const buildBlogDescription = (rawDesc: string): string => {
  const text = stripHtml(rawDesc || '');
  if (!text) return '';
  if (text.length <= 155) return text;
  let cut = text.slice(0, 155);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > 0) {
    cut = cut.slice(0, lastSpace);
  }
  return cut + '…';
};

export const JobDetailPage = () => {
  const { jobId, slug } = useParams<{ jobId?: string; slug?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const stateJob = (location.state as { job?: Post })?.job;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [slug, jobId]);

  const embeddedJob = useMemo(() => {
    if (typeof document === 'undefined') return null;
    try {
      const el = document.getElementById('hj-data');
      if (!el || !el.textContent) return null;
      const data = JSON.parse(el.textContent);
      if (data && data.kind === 'post' && data.post) {
        const matchSlug = Boolean(slug && data.post.slug === slug);
        const matchJobId = Boolean(jobId && data.post.id === jobId);
        if (matchSlug || matchJobId) {
          const wrapDate = (dateVal: any) => {
            if (!dateVal) return null;
            if (typeof dateVal?.toDate === 'function') return dateVal;
            const time = typeof dateVal.seconds === 'number'
              ? dateVal.seconds * 1000
              : (typeof dateVal._seconds === 'number' ? dateVal._seconds * 1000 : new Date(dateVal).getTime());
            const d = isNaN(time) ? new Date(0) : new Date(time);
            const validTime = isNaN(time) ? 0 : time;
            const seconds = Math.floor(validTime / 1000);
            const nanoseconds = (validTime % 1000) * 1000000;
            return {
              seconds,
              nanoseconds,
              toDate: () => d,
              toMillis: () => validTime
            };
          };
          return {
            ...data.post,
            createdAt: wrapDate(data.post.createdAt),
            updatedAt: wrapDate(data.post.updatedAt)
          } as Post;
        }
      }
    } catch {
      // ignore
    }
    return null;
  }, [slug, jobId]);

  const initialPost = stateJob || embeddedJob;

  const [job, setJob] = useState<Post | null>(initialPost);
  const [loading, setLoading] = useState(!initialPost);
  const [, setHasApplied] = useState(false);
  const [adConfig, setAdConfig] = useState<any>(null);
  const [relatedPosts, setRelatedPosts] = useState<Post[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);

  useEffect(() => {
    const key = job?.id || job?.slug || slug || jobId;
    if (!key) return;
    try {
      const saved = JSON.parse(localStorage.getItem('hj_saved_items') || '[]');
      setIsBookmarked(Array.isArray(saved) && saved.includes(key));
    } catch {
      setIsBookmarked(false);
    }
  }, [job?.id, job?.slug, slug, jobId]);

  const seoPath = job?.slug ? `/post/${job.slug}` : (job?.id ? `/jobs/${job.id}` : location.pathname);
  const noindex = job ? !job.slug : !loading;

  const pAny = (job || {}) as any;
  const companyName = s(
    pAny?.company || 
    pAny?.companyName || 
    pAny?.employer || 
    pAny?.organizationName || 
    pAny?.recruiterCompany
  );

  const locationText = s(job?.location);
  const title = s(job?.title);
  const rawDesc = s(job?.description || pAny?.description);
  const salaryValue = s(job?.salary);
  const postTypeValue = s(pAny?.postType);
  const isBlog = postTypeValue === 'blog';
  const blogCategoryValue = s(pAny?.blogCategory);
  const categoryValue = s(pAny?.category ?? job?.category);
  const subcategoryValue = s(pAny?.subcategory);
  const subcategoryNameValue = s(pAny?.subcategoryName);

  const rawJobType = s(pAny?.jobType || pAny?.type);
  const VALID_TYPES = ['Full-time', 'Part-time', 'Remote', 
    'Internship', 'Contract', 'Freelance'];
  const matchedType = VALID_TYPES.find(t => 
    t.toLowerCase() === rawJobType.toLowerCase()
  );
  const jobType = matchedType || rawJobType || '';

  const pageTitle = useMemo(() => {
    if (isBlog) {
      return `${title || 'Blog'} | Hub & Jobs`;
    }
    return buildPageTitle(title, companyName, locationText);
  }, [isBlog, title, companyName, locationText]);

  const pageDescription = useMemo(() => {
    if (isBlog) {
      return buildBlogDescription(rawDesc) || 'Read career guides and articles on Hub & Jobs.';
    }
    return buildPostDescription(rawDesc, locationText, jobType, salaryValue) || 'View job details and apply on Hub & Jobs.';
  }, [isBlog, rawDesc, locationText, jobType, salaryValue]);

  useSeo({
    title: pageTitle,
    description: pageDescription,
    path: seoPath,
    noindex: noindex
  });

  useEffect(() => {
    if (!pageDescription) return;
    const upsertMeta = (attrName: string, attrValue: string, content: string) => {
      let el = document.querySelector(`meta[${attrName}="${attrValue}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };
    upsertMeta('name', 'description', pageDescription);
    upsertMeta('property', 'og:description', pageDescription);
    upsertMeta('name', 'twitter:description', pageDescription);
  }, [pageDescription]);

  const jsonLdData = useMemo(() => {
    if (!job) return null;

    if (isBlog) {
      const blogPosting: any = {
        "@context": "https://schema.org",
        "@type": "BlogPosting"
      };

      if (title) blogPosting.headline = title;
      const plainDesc = buildBlogDescription(rawDesc);
      if (plainDesc) blogPosting.description = plainDesc;
      const thumb = s(job.thumbnail);
      if (thumb) blogPosting.image = thumb;

      const datePublished = safeIsoDate(job.createdAt);
      if (datePublished) blogPosting.datePublished = datePublished;

      const dateModified = safeIsoDate(pAny?.updatedAt);
      if (dateModified) blogPosting.dateModified = dateModified;

      blogPosting.author = {
        "@type": "Organization",
        "name": "Hub & Jobs"
      };

      blogPosting.publisher = {
        "@type": "Organization",
        "name": "Hub & Jobs",
        "logo": {
          "@type": "ImageObject",
          "url": "https://www.hubandjobs.com/logo.png"
        }
      };

      return blogPosting;
    }

    const cat = categoryValue.toLowerCase();
    // Job vs not a job: default to NOT a job (Article) for any category it does not recognise
    const isJob = cat === 'job' || cat === 'internship' || cat.includes('job');

    if (isJob) {
      if (!title || !rawDesc || !job.createdAt || !companyName || companyName === 'Featured Employer' || !locationText) {
        return null;
      }

      const jobPosting: any = {
        "@context": "https://schema.org",
        "@type": "JobPosting",
        "directApply": false
      };

      if (title) jobPosting.title = title;
      if (rawDesc) jobPosting.description = rawDesc;

      const datePosted = safeIsoDate(job.createdAt);
      if (datePosted) jobPosting.datePosted = datePosted;

      if (jobType) {
        const jt = jobType.toUpperCase().replace(/[- ]/g, '_');
        if (['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'INTERN', 'TEMPORARY'].includes(jt)) {
          jobPosting.employmentType = jt;
        }
      }

      jobPosting.hiringOrganization = {
        "@type": "Organization",
        "name": companyName
      };

      jobPosting.jobLocation = {
        "@type": "Place",
        "address": {
          "@type": "PostalAddress",
          "addressLocality": locationText,
          "addressCountry": "NG"
        }
      };

      if (salaryValue && /\d/.test(salaryValue) && !salaryValue.toLowerCase().includes('competitive')) {
        jobPosting.baseSalary = {
          "@type": "MonetaryAmount",
          "currency": "NGN",
          "value": salaryValue
        };
      }

      const validThrough = safeIsoDate(job.deadline);
      if (validThrough) {
        jobPosting.validThrough = validThrough;
      }

      const isRemote = Boolean(pAny?.isRemote || locationText.toLowerCase().includes('remote') || arr(pAny?.tags ?? job.tags).some((t: any) => s(t).toLowerCase() === 'remote'));
      if (isRemote) {
        jobPosting.jobLocationType = "TELECOMMUTE";
        jobPosting.applicantLocationRequirements = {
          "@type": "Country",
          "name": "Nigeria"
        };
      }

      return jobPosting;
    } else {
      const article: any = {
        "@context": "https://schema.org",
        "@type": "Article"
      };

      if (title) article.headline = title;
      if (rawDesc) article.description = rawDesc;
      const thumb = s(job.thumbnail);
      if (thumb) article.image = thumb;

      const datePublished = safeIsoDate(job.createdAt);
      if (datePublished) article.datePublished = datePublished;

      const dateModified = safeIsoDate(pAny?.updatedAt);
      if (dateModified) article.dateModified = dateModified;

      article.publisher = {
        "@type": "Organization",
        "name": "Hub & Jobs",
        "logo": {
          "@type": "ImageObject",
          "url": "https://www.hubandjobs.com/logo.png"
        }
      };

      return article;
    }
  }, [job, isBlog, companyName, locationText, title, rawDesc, jobType, salaryValue, categoryValue, subcategoryValue, subcategoryNameValue, pAny]);

  setJsonLd(job?.id ? `post-jsonld-${job.id}` : 'post-jsonld-placeholder', jsonLdData);

  useEffect(() => {
    const fetchJob = async () => {
      if (stateJob) return;
      try {
        if (!initialPost) {
          setJob(null);
          setLoading(true);
        }
        if (slug) {
          const q = query(collection(db, 'posts'), where('slug', '==', slug), limit(1));
          const querySnapshot = await getDocs(q);
          if (!querySnapshot.empty) {
            const docSnap = querySnapshot.docs[0];
            const data = { id: docSnap.id, ...docSnap.data() } as Post;
            setJob(data);
            incrementViews(data.id);
          } else {
            if (!initialPost) {
              toast.error('Post not found');
            }
          }
        } else if (jobId) {
          const docRef = doc(db, 'posts', jobId);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            setJob({ id: docSnap.id, ...docSnap.data() } as Post);
          } else {
            if (!initialPost) {
              toast.error('Job not found');
            }
          }
        }
      } catch (e) {
        console.error(e);
        if (!initialPost) {
          toast.error('Failed to load job details');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchJob();
  }, [jobId, slug, stateJob, initialPost]);

  useEffect(() => {
    const fetchAdConfig = async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'monetization'));
        if (snap.exists()) setAdConfig(snap.data());
      } catch (e) {}
    };
    fetchAdConfig();
  }, []);

  useEffect(() => {
    if (!auth.currentUser || !job) return;
    const currentJobId = job.id || '';
    if (!currentJobId) { setHasApplied(false); return; }
    const checkApplication = async () => {
      try {
        const q = query(
          collection(db, 'applications'),
          where('jobId', '==', currentJobId),
          where('seekerId', '==', auth.currentUser!.uid)
        );
        const snap = await getDocs(q);
        setHasApplied(!snap.empty);
      } catch {
        setHasApplied(false);
      }
    };
    checkApplication();
  }, [job]);

  useEffect(() => {
    if (!job) return;
    let cancelled = false;

    const loadRelatedPosts = async () => {
      const currentId = s(job?.id);
      const currentSlug = s(job?.slug);

      const wrapDate = (dateVal: any) => {
        if (!dateVal) return null;
        if (typeof dateVal?.toDate === 'function') return dateVal;
        const d = new Date(dateVal);
        const time = isNaN(d.getTime()) ? 0 : d.getTime();
        const seconds = Math.floor(time / 1000);
        const nanoseconds = (time % 1000) * 1000000;
        return {
          seconds,
          nanoseconds,
          toDate: () => d,
          toMillis: () => time
        };
      };

      const processPosts = (rawPosts: any[]) => {
        return arr(rawPosts)
          .filter((p: any) => {
            if (!p || !s(p.title)) return false;
            if (currentId && s(p.id) === currentId) return false;
            if (currentSlug && s(p.slug) === currentSlug) return false;
            return true;
          })
          .map((p: any) => ({
            ...p,
            createdAt: wrapDate(p.createdAt),
            updatedAt: wrapDate(p.updatedAt),
          })) as Post[];
      };

      let fetchedPosts: Post[] = [];

      // 1. Try fetch('/api/posts?limit=60') FIRST
      try {
        const res = await fetch('/api/posts?limit=60');
        if (res.ok) {
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const data = await res.json();
            if (data && Array.isArray(data.posts) && data.posts.length > 0) {
              fetchedPosts = processPosts(data.posts);
            }
          }
        }
      } catch {
        // Fall back to Firestore silently
      }

      if (cancelled) return;

      // 2. Fall back to Firestore if /api/posts failed, errored, was non-JSON, or returned empty array
      if (fetchedPosts.length === 0) {
        try {
          const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(60));
          const snap = await getDocs(q);
          if (cancelled) return;
          const postsData = snap.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          }));
          fetchedPosts = processPosts(postsData);
        } catch {
          // Silent on all errors
        }
      }

      if (!cancelled && fetchedPosts.length > 0) {
        setRelatedPosts(fetchedPosts);
      }
    };

    loadRelatedPosts();

    return () => {
      cancelled = true;
    };
  }, [slug, jobId, job?.id, job?.slug]);

  const displayLocation = locationText || 'Nigeria';
  const salaryText = salaryValue || 'Competitive';
  const requirements = arr(pAny?.requirements ?? (job as any)?.requirements);
  const tagsList = getTags(pAny?.tags ?? job?.tags);

  const nonBlogRelated = useMemo(() => {
    return relatedPosts.filter(p => s((p as any)?.postType) !== 'blog');
  }, [relatedPosts]);

  const similarPosts = useMemo(() => {
    if (!job || isBlog || nonBlogRelated.length === 0) return [];

    const currentCat = s(categoryValue).toLowerCase().replace(/-+$/, '');
    const currentTags = tagsList.map(t => s(t).toLowerCase()).filter(Boolean);

    const categoryMatches = currentCat
      ? nonBlogRelated
          .filter(p => {
            const candCat = s((p as any)?.category).toLowerCase().replace(/-+$/, '');
            return Boolean(candCat && currentCat === candCat);
          })
          .sort((a, b) => getPostTime(b) - getPostTime(a))
      : [];

    const result = categoryMatches.slice(0, 4);

    if (result.length < 2 && currentTags.length > 0) {
      const existingIds = new Set(result.map(p => s(p.id)));
      const tagMatches = nonBlogRelated
        .filter(p => {
          if (existingIds.has(s(p.id))) return false;
          const candTags = getTags((p as any)?.tags).map(t => s(t).toLowerCase()).filter(Boolean);
          return candTags.some(t => currentTags.includes(t));
        })
        .sort((a, b) => getPostTime(b) - getPostTime(a));

      for (const p of tagMatches) {
        if (result.length >= 4) break;
        result.push(p);
        existingIds.add(s(p.id));
      }
    }

    return result;
  }, [job, isBlog, nonBlogRelated, categoryValue, tagsList]);

  const morePosts = useMemo(() => {
    if (!job || isBlog || nonBlogRelated.length === 0) return [];
    const similarIds = new Set(similarPosts.map(p => s(p.id)));
    return nonBlogRelated
      .filter(p => !similarIds.has(s(p.id)))
      .sort((a, b) => getPostTime(b) - getPostTime(a))
      .slice(0, 6);
  }, [job, isBlog, nonBlogRelated, similarPosts]);

  const moreArticles = useMemo(() => {
    if (!job || !isBlog || relatedPosts.length === 0) return [];
    const currentBlogCat = s(blogCategoryValue).toLowerCase();
    return relatedPosts
      .filter(p => s((p as any)?.postType) === 'blog')
      .sort((a, b) => {
        const aMatch = Boolean(currentBlogCat && s((a as any)?.blogCategory).toLowerCase() === currentBlogCat);
        const bMatch = Boolean(currentBlogCat && s((b as any)?.blogCategory).toLowerCase() === currentBlogCat);
        if (aMatch !== bMatch) return aMatch ? -1 : 1;
        return getPostTime(b) - getPostTime(a);
      })
      .slice(0, 4);
  }, [job, isBlog, relatedPosts, blogCategoryValue]);

  const latestOpportunities = useMemo(() => {
    if (!job || !isBlog || nonBlogRelated.length === 0) return [];
    return [...nonBlogRelated]
      .sort((a, b) => getPostTime(b) - getPostTime(a))
      .slice(0, 6);
  }, [job, isBlog, nonBlogRelated]);

  const actionButtons = useMemo(() => {
    if (!job || isBlog) return [];
    const p = (job || {}) as any;
    const list: Array<{
      type: 'link' | 'whatsapp' | 'email';
      url: string;
      label: string;
      bgColor: string;
      icon: any;
      isMailto?: boolean;
    }> = [];

    // 1. Link action
    const rawExternalLink = s(p.externalLink);
    const isLinkEmail = rawExternalLink.includes('@') && !/^https?:\/\//i.test(rawExternalLink);
    if (rawExternalLink && !isLinkEmail) {
      let linkUrl = rawExternalLink;
      if (!/^https?:\/\//i.test(linkUrl)) {
        linkUrl = 'https://' + linkUrl;
      }
      const linkLabel = s(p.externalLinkText || p.ctaText) || 'Apply Now';
      list.push({
        type: 'link',
        url: linkUrl,
        label: linkLabel,
        bgColor: '#1E3B8B',
        icon: ExternalLink
      });
    }

    // 2. WhatsApp action
    const rawWa = s(p.whatsappNumber);
    let waDigits = rawWa.replace(/\D/g, '');
    if (waDigits.length === 11 && waDigits.startsWith('0')) {
      waDigits = '234' + waDigits.slice(1);
    }
    if (waDigits.length > 0) {
      const waUrl = `https://wa.me/${waDigits}`;
      const waLabel = s(p.whatsappButtonText) || 'Send CV on WhatsApp';
      list.push({
        type: 'whatsapp',
        url: waUrl,
        label: waLabel,
        bgColor: '#25D366',
        icon: MessageCircle
      });
    }

    // 3. Email action
    const appEmail = s(p.applicationEmail);
    const directEmail = s(p.email);
    let emailAddr = '';
    if (appEmail.includes('@')) {
      emailAddr = appEmail;
    } else if (directEmail.includes('@')) {
      emailAddr = directEmail;
    } else if (isLinkEmail) {
      emailAddr = rawExternalLink;
    }

    if (emailAddr) {
      const cleanEmail = emailAddr.replace(/^mailto:/i, '').trim();
      if (cleanEmail) {
        const subject = encodeURIComponent(title || 'Job Application');
        const mailtoUrl = `mailto:${cleanEmail}?subject=${subject}`;
        const emailLabel = s(p.emailButtonText) || 'Send On Email';
        list.push({
          type: 'email',
          url: mailtoUrl,
          label: emailLabel,
          bgColor: '#1E3B8B',
          icon: Mail,
          isMailto: true
        });
      }
    }

    return list;
  }, [job, title]);

  const handleShare = () => {
    const postUrl = job?.slug ? `https://www.hubandjobs.com/post/${job.slug}` : `https://www.hubandjobs.com/jobs/${job?.id || jobId || ''}`;
    const text = encodeURIComponent(`Check out this job: ${title || 'Job Opening'} at ${companyName || 'Hub & Jobs'}. View on Hub & Jobs: ${postUrl}`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const handleCopyLink = () => {
    const postUrl = job?.slug ? `https://www.hubandjobs.com/post/${job.slug}` : window.location.href;
    navigator.clipboard.writeText(postUrl).then(() => {
      setCopiedLink(true);
      toast.success('Link copied to clipboard');
      setTimeout(() => setCopiedLink(false), 2000);
    }).catch(() => {
      toast.error('Unable to copy link');
    });
  };

  const handleToggleBookmark = () => {
    const key = job?.id || job?.slug || slug || jobId;
    if (!key) return;
    try {
      const raw = JSON.parse(localStorage.getItem('hj_saved_items') || '[]');
      const list: string[] = Array.isArray(raw) ? raw : [];
      if (list.includes(key)) {
        const next = list.filter(item => item !== key);
        localStorage.setItem('hj_saved_items', JSON.stringify(next));
        setIsBookmarked(false);
        toast.success('Removed from bookmarks');
      } else {
        localStorage.setItem('hj_saved_items', JSON.stringify([...list, key]));
        setIsBookmarked(true);
        toast.success('Saved to bookmarks');
      }
    } catch {
      setIsBookmarked(prev => !prev);
    }
  };

  const cleanHtml = (html: string): string => {
    if (!html || typeof html !== 'string') return '';
    return html
      .replace(/([a-zA-Z])<br\s*\/?>\s*([a-zA-Z])/gi, '$1$2')
      .replace(/&nbsp;/gi, ' ')
      .replace(/  +/g, ' ');
  };

  const renderDescriptionWithAds = (html: string) => {
    if (!html) return null;

    if (!adConfig) {
      return (
        <div
          className="jd-content"
          style={{ color: '#1e293b', width: '100%', overflowWrap: 'anywhere', wordBreak: 'break-word' }}
          dangerouslySetInnerHTML={{ __html: cleanHtml(html) }}
        />
      );
    }

    const adsEnabled = adConfig.masterSwitch && adConfig.articleAdsEnabled;

    if (!adsEnabled) {
      return (
        <div
          className="jd-content"
          style={{ color: '#1e293b', width: '100%', overflowWrap: 'anywhere', wordBreak: 'break-word' }}
          dangerouslySetInnerHTML={{ __html: cleanHtml(html) }}
        />
      );
    }

    const frequency = Number(adConfig.articleAdFrequency) || 3;
    const maxAds = Number(adConfig.articleMaxAds) || 2;

    const chunks = html
      .split(/(?<=<\/p>|<\/h[1-6]>|<\/blockquote>|<\/ul>|<\/ol>)/)
      .filter(chunk => chunk.trim().length > 0);

    const result: React.ReactNode[] = [];
    let adCount = 0;
    let chunksSinceLastAd = 0;

    chunks.forEach((chunk, index) => {
      result.push(
        <div
          key={`chunk-${index}`}
          className="jd-content"
          style={{
            color: '#1e293b',
            width: '100%',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word'
          }}
          dangerouslySetInnerHTML={{ __html: cleanHtml(chunk) }}
        />
      );

      chunksSinceLastAd++;

      if (
        chunksSinceLastAd >= frequency &&
        adCount < maxAds &&
        index < chunks.length - 1
      ) {
        adCount++;
        chunksSinceLastAd = 0;
        result.push(
          <AdUnit
            key={`ad-${adCount}`}
            slot={`article-inline-${adCount}`}
            label="Advertisement"
            className="my-3"
          />
        );
      }
    });

    return result;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#EEF2FF] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#1E3B8B] border-t-transparent animate-spin rounded-sm" />
      </div>
    );
  }

  if (!job) {
    return (
      <div className="min-h-screen bg-[#EEF2FF] px-4 pt-12 text-center">
        <SEO
          title="Opportunity Not Found"
          description="The requested opportunity could not be found."
          noindex
        />
        <p className="text-slate-700 font-semibold mb-2">Job not found</p>
        <button onClick={() => navigate(-1)} className="text-[#1E3B8B] text-sm font-medium">Go Back</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#EEF2FF] overflow-x-hidden lg:overflow-x-clip w-full pb-5 lg:pb-12">

      <style>{`
  * { box-sizing: border-box; }
  
  .jd-content { 
    width: 100%; 
    color: #1e293b;
    font-size: 14px;
    line-height: 1.7;
  }
  
  .jd-content [style] { all: revert; }
  
  .jd-content p { 
    margin-bottom: 12px; 
    overflow-wrap: anywhere;
    word-break: break-word;
    color: #1e293b;
  }
  .jd-content p:empty { display: none; }
  
  .jd-content h1 { font-size: 22px !important; font-weight: 800 !important; color: #0f172a !important; margin-bottom: 12px !important; }
  .jd-content h2 { font-size: 18px !important; font-weight: 700 !important; color: #0f172a !important; margin-bottom: 10px !important; }
  .jd-content h3 { font-size: 16px !important; font-weight: 700 !important; color: #0f172a !important; margin-bottom: 8px !important; }
  .jd-content h4 { font-size: 15px !important; font-weight: 600 !important; color: #1e293b !important; margin-bottom: 8px !important; }
  
  .jd-content strong, .jd-content b { font-weight: 700 !important; color: inherit; }
  .jd-content em, .jd-content i { font-style: italic !important; }
  .jd-content u { text-decoration: underline !important; }
  .jd-content s { text-decoration: line-through !important; }
  
  .jd-content ul { 
    list-style-type: disc !important; 
    padding-left: 20px !important; 
    margin-bottom: 12px !important;
  }
  .jd-content ol { 
    list-style-type: decimal !important; 
    padding-left: 20px !important; 
    margin-bottom: 12px !important;
  }
  .jd-content li { 
    display: list-item !important; 
    margin-bottom: 6px !important;
    color: #1e293b !important;
    line-height: 1.6 !important;
    overflow-wrap: anywhere;
  }
  
  .jd-content [style*="text-align: center"], 
  .jd-content .ql-align-center { text-align: center !important; }
  .jd-content [style*="text-align: right"],
  .jd-content .ql-align-right { text-align: right !important; }
  .jd-content [style*="text-align: justify"],
  .jd-content .ql-align-justify { text-align: justify !important; }
  
  .jd-content span[style*="color"] { color: inherit; }
  .jd-content *[style*="color:"] { }
  .jd-content *[style*="font-size:"] { }
  .jd-content *[style*="font-weight:"] { }
  
  .jd-content blockquote { 
    border-left: 4px solid #1E3B8B !important; 
    padding-left: 16px !important; 
    margin: 12px 0 !important;
    color: #475569 !important;
    font-style: italic !important;
  }
  
  .jd-content a { 
    color: #1E3B8B !important; 
    text-decoration: underline !important;
    word-break: break-all !important;
  }
  
  .jd-content img { 
    max-width: 100% !important; 
    height: auto !important; 
    border-radius: 4px !important;
  }
  
  .jd-content table { 
    max-width: 100% !important; 
    overflow-x: auto !important; 
    display: block !important;
    border-collapse: collapse !important;
  }
  .jd-content td, .jd-content th {
    border: 1px solid #e2e8f0 !important;
    padding: 8px !important;
  }
  
  .jd-content hr { 
    border: none !important; 
    border-top: 1px solid #e2e8f0 !important; 
    margin: 16px 0 !important;
  }

  .jd-content code {
    background: #f1f5f9 !important;
    padding: 2px 6px !important;
    border-radius: 3px !important;
    font-family: monospace !important;
    font-size: 13px !important;
  }
  @media (min-width: 1024px) {
    .jd-content {
      font-size: 16px;
      line-height: 1.8;
    }
    .jd-content p {
      margin-bottom: 16px;
    }
    .jd-content h1 { font-size: 26px !important; margin-top: 24px !important; margin-bottom: 14px !important; }
    .jd-content h2 { font-size: 21px !important; margin-top: 22px !important; margin-bottom: 12px !important; }
    .jd-content h3 { font-size: 18px !important; margin-top: 18px !important; margin-bottom: 10px !important; }
    .jd-content li { margin-bottom: 8px !important; line-height: 1.75 !important; }
  }
`}</style>

      {/* Top Bar */}
      <div className="bg-white px-4 py-3 flex items-center justify-between sticky top-0 lg:static z-10 shadow-[0_1px_3px_rgba(0,0,0,0.08)] lg:mt-6 lg:rounded-sm lg:border lg:border-slate-200 lg:shadow-sm">
        <button onClick={() => navigate(-1)} className="p-1.5 bg-slate-100 rounded-sm border-none cursor-pointer flex items-center gap-1.5 hover:bg-slate-200 transition-colors">
          <ChevronLeft size={20} color="#334155" />
          <span className="hidden lg:inline text-xs font-semibold text-slate-700 pr-1">Back</span>
        </button>
        <span style={{ fontWeight: 700, fontSize: '16px', color: '#0f172a' }}>{isBlog ? 'Blog' : 'Job Details'}</span>
        <button onClick={handleShare} className="p-1.5 bg-slate-100 rounded-sm border-none cursor-pointer flex items-center gap-1.5 hover:bg-slate-200 transition-colors">
          <Share2 size={18} color="#334155" />
          <span className="hidden lg:inline text-xs font-semibold text-slate-700 pr-1">Share</span>
        </button>
      </div>

      {/* Desktop 12-column Detail Grid */}
      <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start lg:mt-6">
        {/* Main Reading Column */}
        <div className="lg:col-span-8 min-w-0">
          {/* Hero Card */}
          {isBlog ? (
            <div className="bg-white rounded-sm p-5 lg:p-8 m-4 lg:mx-0 lg:mt-0 lg:mb-5 text-center lg:text-left shadow-[0_1px_3px_rgba(0,0,0,0.08)] lg:border lg:border-slate-200">
              <h2 className="text-[20px] lg:text-[28px] font-bold text-[#0f172a] mb-3 leading-[1.3] [overflow-wrap:anywhere] break-words">{title}</h2>
              <div className="flex flex-wrap justify-center lg:justify-start items-center gap-2">
                {(BLOG_CATEGORY_LABELS[blogCategoryValue] || blogCategoryValue) && (
                  <span className="bg-[#EEF2FF] text-[#1E3B8B] rounded-sm px-2.5 py-1 text-xs font-semibold">
                    {BLOG_CATEGORY_LABELS[blogCategoryValue] || blogCategoryValue}
                  </span>
                )}
                {formatBlogDate(job.createdAt) && (
                  <span className="text-xs text-slate-500 font-medium">
                    {formatBlogDate(job.createdAt)}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-sm p-5 lg:p-8 m-4 lg:mx-0 lg:mt-0 lg:mb-5 text-center lg:text-left shadow-[0_1px_3px_rgba(0,0,0,0.08)] lg:border lg:border-slate-200">
              <h2
                className={`text-[20px] lg:text-[28px] font-bold text-[#0f172a] leading-[1.3] [overflow-wrap:anywhere] break-words ${companyName && companyName !== 'Featured Employer' ? 'mb-1' : 'mb-4'}`}
              >
                {title}
              </h2>
              {companyName && companyName !== 'Featured Employer' && (
                <p className="text-sm lg:text-base text-slate-500 mb-4">{companyName}</p>
              )}

              <div className={`flex flex-wrap justify-center lg:justify-start gap-2 ${tagsList.length > 0 ? 'mb-2' : 'mb-4'}`}>
                <span className="bg-slate-100 text-slate-600 rounded-sm px-2.5 py-1 text-xs flex items-center gap-1">
                  <MapPin size={12} /> {displayLocation}
                </span>
                {jobType && (
                  <span className="bg-slate-100 text-slate-600 rounded-sm px-2.5 py-1 text-xs flex items-center gap-1">
                    <Briefcase size={12} /> {jobType}
                  </span>
                )}
              </div>

              {tagsList.length > 0 && (
                <div className="flex flex-wrap justify-center lg:justify-start gap-1.5 mb-4">
                  {tagsList.map((tag, idx) => (
                    <span key={idx} className="bg-slate-100 text-slate-600 rounded-full lg:rounded-sm px-2.5 py-[3px] text-[11px] font-medium">
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="border-t border-slate-100 pt-3">
                <span className="text-base lg:text-lg font-semibold text-[#E8B736]">{salaryText}</span>
              </div>
            </div>
          )}

          {/* Post Content */}
          <div className="bg-white rounded-sm p-5 lg:p-8 mx-4 mb-3 lg:mx-0 lg:mb-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)] lg:border lg:border-slate-200 box-border overflow-hidden">
            <div style={{ width: '100%' }}>
              {renderDescriptionWithAds(rawDesc)}
            </div>
          </div>

          {/* Action Buttons: Rendered directly after description in page flow before About card */}
          {!isBlog && actionButtons.length > 0 && (
            <div className="flex flex-wrap gap-2 justify-center lg:justify-start my-4 px-4 lg:px-0 box-border">
              {actionButtons.map((btn, idx) => (
                <a
                  key={idx}
                  href={btn.url}
                  target={btn.isMailto ? undefined : '_blank'}
                  rel={btn.isMailto ? undefined : 'noopener noreferrer'}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    minHeight: '44px',
                    padding: '10px 20px',
                    fontSize: '15px',
                    fontWeight: 600,
                    borderRadius: '2px',
                    width: 'auto',
                    minWidth: '160px',
                    maxWidth: '100%',
                    backgroundColor: btn.bgColor,
                    color: '#ffffff',
                    textDecoration: 'none',
                    boxSizing: 'border-box'
                  }}
                >
                  <btn.icon size={18} />
                  <span>{btn.label}</span>
                </a>
              ))}
            </div>
          )}

          {/* Requirements */}
          {!isBlog && requirements.length > 0 && (
            <div className="bg-white rounded-sm p-5 lg:p-8 mx-4 mb-3 lg:mx-0 lg:mb-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)] lg:border lg:border-slate-200 box-border">
              <h3 className="text-[13px] lg:text-sm font-semibold text-[#0f172a] mb-3 uppercase tracking-wider">Requirements</h3>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {requirements.map((req: any, idx: number) => {
                  const reqText = s(req);
                  if (!reqText) return null;
                  return (
                    <li key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '10px' }}>
                      <div style={{ width: '6px', height: '6px', borderRadius: '2px', backgroundColor: '#1E3B8B', marginTop: '7px', flexShrink: 0 }} />
                      <span className="text-sm lg:text-[15px] text-slate-600 leading-[1.6] [overflow-wrap:anywhere]">{reqText}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Footer / About Card */}
          <div className="bg-white rounded-sm p-6 mx-4 mb-4 lg:mx-0 lg:mb-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)] lg:border lg:border-slate-200 text-center box-border">
            <p style={{ fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>Hub <span style={{ color: '#E8B736' }}>&</span> Jobs</p>
            <p style={{ fontSize: '13px', color: '#94a3b8', marginTop: '4px', lineHeight: '1.6' }}>Connecting top talent with exciting opportunities across Nigeria and beyond.</p>
          </div>

          {isBlog ? (
            <>
              {/* More Articles (shown inline on mobile; desktop displays in sticky sidebar) */}
              {moreArticles.length > 0 && (
                <section className="mx-4 lg:hidden">
                  <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: '24px 0 12px' }}>
                    More articles
                  </h3>
                  <div>
                    {moreArticles.map(p => (
                      <div key={p.id} style={{ marginBottom: '12px' }}>
                        <Link
                          to={postPath(p)}
                          state={{ job: p }}
                          style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
                        >
                          <JobCard post={p} compact showExcerpt={false} />
                        </Link>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Latest Opportunities */}
              {latestOpportunities.length > 0 && (
                <section className="mx-4 mb-4 lg:mx-0 lg:mb-6">
                  <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: '24px 0 12px' }}>
                    Latest opportunities
                  </h3>
                  <div className="lg:grid lg:grid-cols-2 lg:gap-3">
                    {latestOpportunities.map(p => (
                      <div key={p.id} className="mb-3 lg:mb-0">
                        <Link
                          to={postPath(p)}
                          state={{ job: p }}
                          style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
                        >
                          <JobCard post={p} compact showExcerpt={false} />
                        </Link>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: '8px', marginBottom: '8px' }}>
                    <Link
                      to="/jobs"
                      style={{
                        fontSize: '14px',
                        color: '#1E3B8B',
                        fontWeight: 600,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                    >
                      See all opportunities
                    </Link>
                  </div>
                </section>
              )}
            </>
          ) : (
            <>
              {/* Similar Opportunities (shown inline on mobile; desktop displays in sticky sidebar) */}
              {similarPosts.length > 0 && (
                <section className="mx-4 lg:hidden">
                  <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: '24px 0 12px' }}>
                    Similar opportunities
                  </h3>
                  <div>
                    {similarPosts.map(p => (
                      <div key={p.id} style={{ marginBottom: '12px' }}>
                        <Link
                          to={postPath(p)}
                          state={{ job: p }}
                          style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
                        >
                          <JobCard post={p} compact showExcerpt={false} />
                        </Link>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* More Opportunities */}
              {morePosts.length > 0 && (
                <section className="mx-4 mb-4 lg:mx-0 lg:mb-6">
                  <h3 style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: '24px 0 12px' }}>
                    More opportunities
                  </h3>
                  <div className="lg:grid lg:grid-cols-2 lg:gap-3">
                    {morePosts.map(p => (
                      <div key={p.id} className="mb-3 lg:mb-0">
                        <Link
                          to={postPath(p)}
                          state={{ job: p }}
                          style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
                        >
                          <JobCard post={p} compact showExcerpt={false} />
                        </Link>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: '8px', marginBottom: '8px' }}>
                    <Link
                      to="/jobs"
                      style={{
                        fontSize: '14px',
                        color: '#1E3B8B',
                        fontWeight: 600,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                    >
                      See all opportunities
                    </Link>
                  </div>
                </section>
              )}
            </>
          )}

          <div className="mx-4 lg:mx-0">
            <AdUnit slot="jobdetail-footer" label="Advertisement" />
          </div>
        </div>

        {/* Sticky Right Sidebar (Desktop >= 1024px) */}
        <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-20 space-y-5">
          {/* Quick Summary & Action Card */}
          <div className="bg-white rounded-sm border border-slate-200 shadow-sm p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3B8B] border-b-2 border-[#E8B736] pb-2 mb-4">
              {isBlog ? 'Article Summary' : 'Quick Summary'}
            </h3>

            {isBlog ? (
              <dl className="space-y-3 text-sm mb-5">
                {(BLOG_CATEGORY_LABELS[blogCategoryValue] || blogCategoryValue) && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium">Category</dt>
                    <dd className="text-slate-900 font-semibold text-right">
                      {BLOG_CATEGORY_LABELS[blogCategoryValue] || blogCategoryValue}
                    </dd>
                  </div>
                )}
                {formatBlogDate(job.createdAt) && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                      <Calendar size={14} className="text-[#1E3B8B]" /> Published
                    </dt>
                    <dd className="text-slate-900 font-semibold text-right">
                      {formatBlogDate(job.createdAt)}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <dl className="space-y-3 text-sm mb-5">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-500 font-medium">Compensation</dt>
                  <dd className="font-bold text-[#E8B736] text-right">{salaryText}</dd>
                </div>
                {companyName && companyName !== 'Featured Employer' && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                      <Building2 size={14} className="text-[#1E3B8B]" /> Organization
                    </dt>
                    <dd className="text-slate-900 font-semibold text-right">{companyName}</dd>
                  </div>
                )}
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                    <MapPin size={14} className="text-[#1E3B8B]" /> Location
                  </dt>
                  <dd className="text-slate-900 font-semibold text-right">{displayLocation}</dd>
                </div>
                {jobType && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                      <Briefcase size={14} className="text-[#1E3B8B]" /> Job Type
                    </dt>
                    <dd className="text-slate-900 font-semibold text-right">{jobType}</dd>
                  </div>
                )}
                {formatBlogDate(job.createdAt) && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                      <Calendar size={14} className="text-[#1E3B8B]" /> Posted
                    </dt>
                    <dd className="text-slate-900 font-semibold text-right">{formatBlogDate(job.createdAt)}</dd>
                  </div>
                )}
                {formatBlogDate(job.deadline) && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                      <Calendar size={14} className="text-[#E8B736]" /> Deadline
                    </dt>
                    <dd className="text-slate-900 font-semibold text-right">{formatBlogDate(job.deadline)}</dd>
                  </div>
                )}
              </dl>
            )}

            {/* Primary Apply / Action Buttons */}
            {!isBlog && actionButtons.length > 0 && (
              <div className="space-y-2.5 mb-4 pt-3 border-t border-slate-100">
                {actionButtons.map((btn, idx) => (
                  <a
                    key={`sidebar-btn-${idx}`}
                    href={btn.url}
                    target={btn.isMailto ? undefined : '_blank'}
                    rel={btn.isMailto ? undefined : 'noopener noreferrer'}
                    style={{ backgroundColor: btn.bgColor }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-sm text-white text-sm font-semibold flex items-center justify-center gap-2 no-underline hover:opacity-95 transition-opacity"
                  >
                    <btn.icon size={17} />
                    <span>{btn.label}</span>
                  </a>
                ))}
              </div>
            )}

            {/* Share & Bookmark Controls */}
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleShare}
                className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-sm border border-slate-200 bg-slate-50 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
              >
                <Share2 size={14} />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-sm border border-slate-200 bg-slate-50 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
              >
                {copiedLink ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copiedLink ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleBookmark}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-sm border text-xs font-semibold cursor-pointer transition-colors ${
                  isBookmarked
                    ? 'border-[#1E3B8B] bg-[#EEF2FF] text-[#1E3B8B]'
                    : 'border-slate-200 bg-slate-50 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] text-slate-700'
                }`}
              >
                <Bookmark size={14} className={isBookmarked ? 'fill-[#1E3B8B] text-[#1E3B8B]' : ''} />
                <span>{isBookmarked ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          </div>

          {/* Related Opportunities / More Articles in Sidebar */}
          {isBlog ? (
            moreArticles.length > 0 && (
              <div className="bg-white rounded-sm border border-slate-200 shadow-sm p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3B8B] border-b-2 border-[#E8B736] pb-2 mb-3">
                  More Articles
                </h3>
                <div className="space-y-2.5">
                  {moreArticles.map(p => (
                    <Link
                      key={`side-art-${p.id}`}
                      to={postPath(p)}
                      state={{ job: p }}
                      className="block no-underline text-inherit"
                    >
                      <JobCard post={p} compact showExcerpt={false} />
                    </Link>
                  ))}
                </div>
                <div className="mt-3 pt-2 border-t border-slate-100">
                  <Link to="/blog" className="text-xs font-semibold text-[#1E3B8B] hover:underline no-underline">
                    Explore all articles →
                  </Link>
                </div>
              </div>
            )
          ) : (
            similarPosts.length > 0 && (
              <div className="bg-white rounded-sm border border-slate-200 shadow-sm p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3B8B] border-b-2 border-[#E8B736] pb-2 mb-3">
                  Similar Opportunities
                </h3>
                <div className="space-y-2.5">
                  {similarPosts.map(p => (
                    <Link
                      key={`side-sim-${p.id}`}
                      to={postPath(p)}
                      state={{ job: p }}
                      className="block no-underline text-inherit"
                    >
                      <JobCard post={p} compact showExcerpt={false} />
                    </Link>
                  ))}
                </div>
                <div className="mt-3 pt-2 border-t border-slate-100">
                  <Link to="/jobs" className="text-xs font-semibold text-[#1E3B8B] hover:underline no-underline">
                    See all opportunities →
                  </Link>
                </div>
              </div>
            )
          )}
        </aside>
      </div>
    </div>
  );
};

export default JobDetailPage;
