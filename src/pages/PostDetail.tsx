import { useParams, Link } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { 
  Calendar, 
  Tag, 
  Share2, 
  ArrowLeft, 
  Facebook, 
  Twitter, 
  Linkedin, 
  Copy, 
  Clock,
  TrendingUp,
  Bookmark,
  ChevronRight,
  Github,
  Search,
  ArrowRight,
  MessageCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { getPostBySlug, incrementViews } from '../lib/posts';
import { Post } from '../types';
import { Helmet } from 'react-helmet-async';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useSeo, setJsonLd } from '../lib/seo';
import { SEO } from '../components/SEO';

export const PostDetail = () => {
  const { slug } = useParams<{ slug: string }>();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);

  useEffect(() => {
    const key = post?.id || post?.slug || slug;
    if (!key) return;
    try {
      const saved = JSON.parse(localStorage.getItem('hj_saved_items') || '[]');
      setIsBookmarked(Array.isArray(saved) && saved.includes(key));
    } catch {
      setIsBookmarked(false);
    }
  }, [post?.id, post?.slug, slug]);

  useSeo({
    title: post ? `${post.title} | Hub & Jobs` : (!loading ? 'Post Not Found | Hub & Jobs' : 'Opportunity Details | Hub & Jobs'),
    description: post ? (post.description || post.title) : (!loading ? 'The post you are looking for does not exist.' : 'Read details on Hub & Jobs.'),
    path: `/post/${slug}`,
    image: post?.thumbnail,
    noindex: !loading && !post
  });

  useEffect(() => {
    if (!post) return;

    const cat = (post.category || '').toLowerCase();
    const isJob = cat === 'job' || cat === 'internship' || (
      cat && 
      !['scholarship', 'free-course', 'udemy-coupon', 'opportunity', 'blog', 'course', 'courses'].includes(cat) &&
      !cat.includes('scholarship') &&
      !cat.includes('course') &&
      !cat.includes('opportunity')
    );

    let jsonLdData: any = null;

    if (isJob) {
      const p = post as any;
      const jobPosting: any = {
        "@context": "https://schema.org",
        "@type": "JobPosting",
        "directApply": false
      };

      if (post.title) jobPosting.title = post.title;
      if (post.description) jobPosting.description = post.description;

      const datePosted = post.createdAt?.toDate ? post.createdAt.toDate().toISOString() : (post.createdAt ? new Date(post.createdAt).toISOString() : null);
      if (datePosted) jobPosting.datePosted = datePosted;

      if (p.jobType) {
        const jt = p.jobType.toUpperCase().replace(/[- ]/g, '_');
        if (['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'INTERN', 'TEMPORARY'].includes(jt)) {
          jobPosting.employmentType = jt;
        }
      }

      if (p.company) {
        jobPosting.hiringOrganization = {
          "@type": "Organization",
          "name": p.company
        };
      }

      if (post.location) {
        jobPosting.jobLocation = {
          "@type": "Place",
          "address": {
            "@type": "PostalAddress",
            "addressLocality": post.location,
            "addressCountry": "NG"
          }
        };
      }

      if (post.salary && /\d/.test(post.salary) && !post.salary.toLowerCase().includes('competitive')) {
        jobPosting.baseSalary = {
          "@type": "MonetaryAmount",
          "currency": "NGN",
          "value": post.salary
        };
      }

      const validThrough = post.deadline?.toDate ? post.deadline.toDate().toISOString() : (post.deadline ? new Date(post.deadline).toISOString() : null);
      if (validThrough) {
        jobPosting.validThrough = validThrough;
      }

      const isRemote = p.isRemote || (post.location && post.location.toLowerCase().includes('remote')) || post.tags?.some(t => t.toLowerCase() === 'remote');
      if (isRemote) {
        jobPosting.jobLocationType = "TELECOMMUTE";
        jobPosting.applicantLocationRequirements = {
          "@type": "Country",
          "name": "Nigeria"
        };
      }

      jsonLdData = jobPosting;
    } else {
      const article: any = {
        "@context": "https://schema.org",
        "@type": "Article"
      };

      if (post.title) article.headline = post.title;
      if (post.description) article.description = post.description;
      if (post.thumbnail) article.image = post.thumbnail;

      const datePublished = post.createdAt?.toDate ? post.createdAt.toDate().toISOString() : (post.createdAt ? new Date(post.createdAt).toISOString() : null);
      if (datePublished) article.datePublished = datePublished;

      article.publisher = {
        "@type": "Organization",
        "name": "Hub & Jobs",
        "logo": {
          "@type": "ImageObject",
          "url": "https://www.hubandjobs.com/logo.png"
        }
      };

      jsonLdData = article;
    }

    return setJsonLd(`post-jsonld-${post.id}`, jsonLdData);
  }, [post]);

  useEffect(() => {
    const fetchPost = async () => {
      if (!slug) return;
      
      try {
        setLoading(true);
        const data = await getPostBySlug(slug);
        if (data) {
          setPost(data);
          // Increment views
          incrementViews(data.id);
        }
      } catch (error) {
        console.error('Error fetching post:', error);
        toast.error('Failed to load post content');
      } finally {
        setLoading(false);
        window.scrollTo(0, 0);
      }
    };

    fetchPost();
  }, [slug]);

  const cleanHtml = (html: string): string => {
    if (!html) return '';
    const withoutBr = html
      .replace(/([a-zA-Z])<br\s*\/?>\s*([a-zA-Z])/gi, '$1$2')
      .replace(/&nbsp;/gi, ' ')
      .replace(/  +/g, ' ');
    return withoutBr.replace(/\s*style="[^"]*"/gi, '').replace(/\s*style='[^']*'/gi, '');
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    toast.success('Link copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(`Check out: ${post?.title || 'Hub & Jobs'} — ${window.location.href}`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const handleToggleBookmark = () => {
    const key = post?.id || post?.slug || slug;
    if (!key) return;
    try {
      const raw = JSON.parse(localStorage.getItem('hj_saved_items') || '[]');
      const list: string[] = Array.isArray(raw) ? raw : [];
      if (list.includes(key)) {
        localStorage.setItem('hj_saved_items', JSON.stringify(list.filter(item => item !== key)));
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

  const formatDate = (date: any) => {
    if (!date) return 'N/A';
    try {
      const d = date.toDate ? date.toDate() : new Date(date);
      return format(d, 'MMMM dd, yyyy');
    } catch (e) {
      return 'N/A';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-gray-950">
        <div className="animate-spin rounded-sm h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white dark:bg-gray-950 p-6">
        <SEO
          title="Post Not Found"
          description="The post you are looking for does not exist."
          noindex
        />
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">Post not found</h2>
        <Link to="/" className="text-primary font-bold flex items-center">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50/50 dark:bg-black lg:bg-[#EEF2FF] lg:dark:bg-[#EEF2FF] pb-20">
      <Helmet>
        <title>{post.seoTitle || post.title} | Hub & Jobs</title>
        <meta name="description" content={post.metaDescription || post.title} />
        {post.ogImage && <meta property="og:image" content={post.ogImage} />}
      </Helmet>

      {/* 1. PROGRESS BAR */}
      <motion.div 
        className="fixed top-0 left-0 h-1 bg-emerald-500 z-[60] origin-left"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 1 }}
      />

      <div className="max-w-4xl lg:max-w-none mx-auto px-6 lg:px-0 py-12 lg:py-8">
        <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
          <div className="lg:col-span-8 min-w-0">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white dark:bg-gray-900 rounded-sm shadow-xl shadow-gray-200/20 dark:shadow-none border border-gray-100 dark:border-gray-800 overflow-hidden"
            >
          {/* IMAGE HEADER */}
          {post.thumbnail && (
            <div className="relative aspect-[21/9]">
              <img 
                src={post.thumbnail} 
                alt={post.title} 
                className="w-full h-full object-cover"
              />
              <div className="absolute top-6 left-6">
                <span className="px-4 py-2 bg-emerald-500 text-white text-[10px] font-black uppercase tracking-widest rounded-sm shadow-lg">
                  {post.category}
                </span>
              </div>
            </div>
          )}

          {/* 3. POST HEADER */}
          <div className="p-8 md:p-14 min-w-0">
            <div className="flex flex-wrap items-center gap-4 mb-8">
              <div className="flex items-center text-[10px] font-bold text-gray-400 bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-sm uppercase tracking-widest">
                <Calendar className="h-3.5 w-3.5 mr-2 text-emerald-500" />
                {formatDate(post.createdAt)}
              </div>
              <div className="flex items-center text-[10px] font-bold text-gray-400 bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-sm uppercase tracking-widest">
                <Clock className="h-3.5 w-3.5 mr-2 text-primary" />
                5 min read
              </div>
            </div>

            <h1 className="post-title text-3xl md:text-5xl font-black text-gray-900 dark:text-white leading-[1.1] mb-10 tracking-tight">
              {post.title}
            </h1>

            {/* 5. POST CONTENT */}
            <div className="w-full max-w-full">
              <style>{`
                .post-body, .post-body * { text-align: left !important; word-break: normal !important; overflow-wrap: break-word !important; hyphens: none !important; white-space: normal !important; }
                .post-body { line-height: 1.7; font-size: 16px; color: #475569; }
                .dark .post-body { color: #e2e8f0; }
                .post-body p { margin: 0 0 12px; }
                .post-body h1 { font-size: 22px; margin: 20px 0 8px; color: #0f172a; }
                .dark .post-body h1 { color: #f8fafc; }
                .post-body h2 { font-size: 20px; margin: 20px 0 8px; color: #0f172a; }
                .dark .post-body h2 { color: #f8fafc; }
                .post-body h3 { font-size: 18px; margin: 16px 0 8px; color: #1e293b; }
                .dark .post-body h3 { color: #f1f5f9; }
                .post-body ul, .post-body ol { padding-left: 20px; margin: 0 0 12px; }
                .post-body li { margin-bottom: 6px; }
                .post-body a { color: #1e3b8b; text-decoration: underline; font-weight: 700; }
                .post-body img { max-width: 100%; height: auto; border-radius: 2px; margin: 20px 0; }
                @media (min-width: 1024px) {
                  .post-body { font-size: 17px; line-height: 1.85; }
                  .post-body p { margin: 0 0 16px; }
                }
              `}</style>
              <div 
                className="post-body"
                dangerouslySetInnerHTML={{ __html: cleanHtml(post.description || '') }}
              />
            </div>

            {/* APPLY BUTTONS - MOVED BELOW CONTENT */}
            {(post.externalLink || post.whatsappNumber) && (
              <div className="mt-12 pt-12 border-t border-gray-100 dark:border-gray-800 flex flex-col md:flex-row gap-4">
                {post.externalLink && (
                  <a 
                    href={post.externalLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center px-10 py-5 bg-primary text-white font-black text-sm uppercase tracking-[0.2em] rounded-sm shadow-2xl shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all flex-1 text-center"
                  >
                    {post.ctaText || post.externalLinkText || 'Apply Now'}
                    <ArrowRight className="ml-3 h-5 w-5" />
                  </a>
                )}
                
                {post.whatsappNumber && (
                  <a 
                    href={`https://wa.me/${post.whatsappNumber.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center px-10 py-5 bg-green-500 text-white font-black text-sm uppercase tracking-[0.2em] rounded-sm shadow-2xl shadow-green-500/20 hover:scale-[1.02] active:scale-95 transition-all flex-1 text-center"
                  >
                    {post.whatsappButtonText || 'Contact on WhatsApp'}
                    <MessageCircle className="ml-3 h-5 w-5" />
                  </a>
                )}
              </div>
            )}
              </div>
            </motion.div>
          </div>

          {/* Sticky Right Sidebar (Desktop >= 1024px) */}
          <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-20 space-y-5">
            <div className="bg-white rounded-sm border border-slate-200 shadow-sm p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3B8B] border-b-2 border-[#E8B736] pb-2 mb-4">
                Quick Summary
              </h3>

              <dl className="space-y-3 text-sm mb-5">
                {post.category && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-[#1E3B8B]" /> Category
                    </dt>
                    <dd className="text-slate-900 font-semibold text-right capitalize">{post.category}</dd>
                  </div>
                )}
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-[#1E3B8B]" /> Published
                  </dt>
                  <dd className="text-slate-900 font-semibold text-right">{formatDate(post.createdAt)}</dd>
                </div>
                {(post as any).company && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium">Organization</dt>
                    <dd className="text-slate-900 font-semibold text-right">{(post as any).company}</dd>
                  </div>
                )}
                {post.location && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium">Location</dt>
                    <dd className="text-slate-900 font-semibold text-right">{post.location}</dd>
                  </div>
                )}
                {post.salary && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium">Compensation</dt>
                    <dd className="font-bold text-[#E8B736] text-right">{post.salary}</dd>
                  </div>
                )}
                {post.deadline && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium">Deadline</dt>
                    <dd className="text-slate-900 font-semibold text-right">{formatDate(post.deadline)}</dd>
                  </div>
                )}
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#1E3B8B]" /> Read time
                  </dt>
                  <dd className="text-slate-900 font-semibold text-right">5 min read</dd>
                </div>
              </dl>

              {(post.externalLink || post.whatsappNumber) && (
                <div className="space-y-2.5 mb-4 pt-3 border-t border-slate-100">
                  {post.externalLink && (
                    <a
                      href={post.externalLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[44px] px-4 py-2.5 bg-[#1E3B8B] hover:bg-[#162d6e] text-white text-sm font-semibold rounded-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>{post.ctaText || post.externalLinkText || 'Apply Now'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </a>
                  )}
                  {post.whatsappNumber && (
                    <a
                      href={`https://wa.me/${post.whatsappNumber.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[44px] px-4 py-2.5 bg-[#25D366] hover:opacity-95 text-white text-sm font-semibold rounded-sm flex items-center justify-center gap-2 transition-opacity"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>{post.whatsappButtonText || 'Contact on WhatsApp'}</span>
                    </a>
                  )}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleShareWhatsApp}
                  className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-sm border border-slate-200 bg-slate-50 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] text-slate-700 text-xs font-semibold transition-colors"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-sm border border-slate-200 bg-slate-50 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] text-slate-700 text-xs font-semibold transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleBookmark}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-sm border text-xs font-semibold transition-colors ${
                    isBookmarked
                      ? 'border-[#1E3B8B] bg-[#EEF2FF] text-[#1E3B8B]'
                      : 'border-slate-200 bg-slate-50 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] text-slate-700'
                  }`}
                >
                  <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-[#1E3B8B] text-[#1E3B8B]' : ''}`} />
                  <span>{isBookmarked ? 'Saved' : 'Save'}</span>
                </button>
              </div>
            </div>

            <div className="bg-white rounded-sm border border-slate-200 shadow-sm p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3B8B] border-b-2 border-[#E8B736] pb-2 mb-3">
                Explore More
              </h3>
              <ul className="space-y-1 text-sm">
                {post.category && (
                  <li>
                    <Link
                      to={`/category/${post.category}`}
                      className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors"
                    >
                      <span className="capitalize">More in {post.category}</span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </Link>
                  </li>
                )}
                <li>
                  <Link
                    to="/jobs"
                    className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors"
                  >
                    <span>Browse All Jobs</span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </Link>
                </li>
                <li>
                  <Link
                    to="/blog"
                    className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors"
                  >
                    <span>Career Blog &amp; Guides</span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </Link>
                </li>
                <li>
                  <Link
                    to="/documents/cv"
                    className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors"
                  >
                    <span>CV Builder</span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </Link>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default PostDetail;
