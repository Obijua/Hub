import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Search, 
  Briefcase, 
  MapPin, 
  Bookmark, 
  ChevronRight 
} from 'lucide-react';
import { collection, query, orderBy, onSnapshot, getDocs, where, doc, getDoc } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Post } from '../types';
import AdUnit from '../components/AdUnit';
import { useSeo, setJsonLd } from '../lib/seo';
import { postPath } from '../lib/utils';
import { Sidebar } from '../components/Sidebar';

export const HomePage = () => {
  const currentYear = new Date().getFullYear();
  useSeo({
    title: `Hub & Jobs | Jobs in Nigeria, Scholarships & Opportunities (${currentYear})`,
    description: `Find the latest job vacancies in Nigeria, remote jobs, scholarships, internships, and free courses. Apply today on Hub & Jobs.`,
    path: '/'
  });

  useEffect(() => {
    return setJsonLd('home-jsonld', {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          "name": "Hub & Jobs",
          "alternateName": ["Hub and Jobs", "HubandJobs", "hubandjobs.com"],
          "url": "https://www.hubandjobs.com/",
          "potentialAction": {
            "@type": "SearchAction",
            "target": "https://www.hubandjobs.com/search?q={search_term_string}",
            "query-input": "required name=search_term_string"
          }
        },
        {
          "@type": "Organization",
          "name": "Hub & Jobs",
          "url": "https://www.hubandjobs.com/",
          "logo": "https://www.hubandjobs.com/logo.png"
        }
      ]
    });
  }, []);
  const navigate = useNavigate();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubcategory, setSelectedSubcategory] = useState('All');
  const [savedPostIds, setSavedPostIds] = useState<string[]>([]);
  const [adConfig, setAdConfig] = useState<any>(null);

  const [subcategories, setSubcategories] = useState<{ name: string; slug: string; order: number; active: boolean }[]>([]);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 10;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedSubcategory]);

  useEffect(() => {
    const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const postsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Post[];
      setPosts(postsData);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching posts:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    fetch('/api/posts?limit=50')
      .then(res => {
        if (!res.ok) return null;
        return res.json();
      })
      .then(data => {
        if (data && Array.isArray(data.posts)) {
          setPosts(prev => {
            if (prev.length > 0) return prev;
            const transformed = data.posts.map((p: any) => {
              const wrapDate = (dateStr: string) => {
                if (!dateStr) return null;
                const d = new Date(dateStr);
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
              return {
                ...p,
                createdAt: wrapDate(p.createdAt),
                updatedAt: wrapDate(p.updatedAt),
              };
            });
            setLoading(false);
            return transformed;
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const fetchSubcategories = async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'subcategories'));
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data?.items)) {
            const activeSorted = data.items
              .filter((item: any) =>
                item &&
                item.active === true &&
                typeof item.name === 'string' &&
                typeof item.slug === 'string' &&
                item.name.trim() !== '' &&
                item.slug.trim() !== ''
              )
              .sort((a: any, b: any) => (Number(a.order) || 0) - (Number(b.order) || 0));
            setSubcategories(activeSorted);
            return;
          }
        }
        setSubcategories([]);
      } catch (error) {
        console.error("Error fetching subcategories:", error);
        setSubcategories([]);
      }
    };

    fetchSubcategories();
  }, []);

  useEffect(() => {
    const fetchUserInteractions = async () => {
      if (!auth.currentUser) return;
      try {
        const savedQuery = query(collection(db, 'savedPosts'), where('userId', '==', auth.currentUser.uid));
        const savedSnap = await getDocs(savedQuery);
        setSavedPostIds(savedSnap.docs.map(d => d.data().postId));
      } catch (e) {
        console.error(e);
      }
    };
    fetchUserInteractions();
  }, []);

  useEffect(() => {
    const fetchAdConfig = async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'monetization'));
        if (snap.exists()) setAdConfig(snap.data());
      } catch (e) {}
    };
    fetchAdConfig();
  }, []);

  const toggleSave = async (e: React.MouseEvent, postId: string) => {
    e.stopPropagation();
    if (!auth.currentUser) {
      return;
    }
    try {
      if (savedPostIds.includes(postId)) {
        setSavedPostIds(prev => prev.filter(id => id !== postId));
      } else {
        setSavedPostIds(prev => [...prev, postId]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const opportunityPosts = posts.filter(post => (post as any)?.postType !== 'blog');

  const usedSubcategorySlugs = new Set(
    opportunityPosts
      .map(post => typeof (post as any)?.subcategory === 'string' ? (post as any).subcategory.toLowerCase().trim() : '')
      .filter(Boolean)
  );

  const visibleSubcategories = subcategories.filter(sub =>
    usedSubcategorySlugs.has(sub.slug.toLowerCase().trim())
  );

  const filteredPosts = opportunityPosts.filter(post => {
    const pAny = post as any;
    const comp = pAny.company || pAny.employer || '';
    const matchesSearch = (post.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          comp.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSubcategory = selectedSubcategory === 'All' || (() => {
      const postSub = typeof pAny.subcategory === 'string' ? pAny.subcategory.toLowerCase().trim() : '';
      return Boolean(postSub && postSub === selectedSubcategory.toLowerCase().trim());
    })();
    return matchesSearch && matchesSubcategory;
  });

  const totalPages = Math.ceil(filteredPosts.length / PAGE_SIZE) || 1;
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const currentPosts = filteredPosts.slice(startIndex, startIndex + PAGE_SIZE);

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      if (currentPage > 3) {
        pages.push('...');
      }
      for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) {
        if (!pages.includes(i)) {
          pages.push(i);
        }
      }
      if (currentPage < totalPages - 2) {
        pages.push('...');
      }
      if (!pages.includes(totalPages)) {
        pages.push(totalPages);
      }
    }
    return pages;
  };

  return (
    <div className="min-h-screen bg-[#EEF2FF] px-4 pt-4 pb-24 md:px-0 md:pt-6 md:pb-12">
      {/* Search Bar */}
      <div className="relative mb-4 md:max-w-xl">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
          <Search size={18} />
        </div>
        <input 
          type="text"
          placeholder="Search jobs, companies..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full bg-white shadow-sm rounded-sm pl-10 pr-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none border-none"
        />
      </div>

      <AdUnit slot="homepage-top" label="Advertisement" />

      {/* Sub-category Filter Chips */}
      {visibleSubcategories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto md:flex-wrap no-scrollbar mb-4 md:mb-6 pb-1">
          <button
            onClick={() => setSelectedSubcategory('All')}
            className={`px-3 py-1.5 text-sm rounded-sm whitespace-nowrap transition-all border ${
              selectedSubcategory === 'All' 
                ? 'bg-[#1E3B8B] text-white border-[#1E3B8B] font-semibold' 
                : 'bg-white text-slate-600 border-slate-200 shadow-sm hover:bg-slate-50'
            }`}
          >
            All
          </button>
          {visibleSubcategories.map((sub) => {
            const isActive = selectedSubcategory.toLowerCase().trim() === sub.slug.toLowerCase().trim();
            return (
              <button
                key={sub.slug}
                onClick={() => setSelectedSubcategory(sub.slug)}
                className={`px-3 py-1.5 text-sm rounded-sm whitespace-nowrap transition-all border ${
                  isActive 
                    ? 'bg-[#1E3B8B] text-white border-[#1E3B8B] font-semibold' 
                    : 'bg-white text-slate-600 border-slate-200 shadow-sm hover:bg-slate-50'
                }`}
              >
                {sub.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop 12-column Feed + Sticky Sidebar */}
      <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
        <div className="lg:col-span-8">
          {/* Section Title */}
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-base text-slate-900">Recent Opportunities</h2>
            <Link to="/jobs" className="text-xs font-semibold text-[#1E3B8B] flex items-center gap-0.5">
              See all <ChevronRight size={14} />
            </Link>
          </div>

          {/* Job Cards List */}
          {loading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="bg-white shadow-sm rounded-sm p-4 h-32 animate-pulse" />
              ))}
            </div>
          ) : currentPosts.length === 0 ? (
            <div className="bg-white shadow-sm rounded-sm p-8 text-center mt-4">
              <Briefcase size={40} className="mx-auto text-slate-300 mb-2" />
              <p className="font-semibold text-slate-700 text-sm">No jobs found</p>
              <p className="text-xs text-slate-400 mt-1">Try adjusting your search criteria</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-5">
          {currentPosts.map((post, index) => {
            const isSaved = savedPostIds.includes(post.id);
            const pAny = post as any;
            const companyName = pAny.company || pAny.employer || pAny.organizationName || pAny.recruiterCompany || '';
            const locationText = post.location || '';
            const rawJobType = pAny?.jobType || pAny?.type || '';
            const VALID_TYPES = ['Full-time', 'Part-time', 'Remote', 'Internship', 'Contract', 'Freelance'];
            const matchedType = VALID_TYPES.find(t => t.toLowerCase() === rawJobType.toLowerCase());
            const jobType = matchedType || rawJobType || '';
            const salaryText = post.salary || '';

            const showInFeedAd =
              adConfig?.masterSwitch &&
              adConfig?.homepageAdsEnabled &&
              Number(adConfig?.homepageAdFrequency) > 0 &&
              (index + 1) % Number(adConfig.homepageAdFrequency) === 0 &&
              Math.floor((index + 1) / Number(adConfig.homepageAdFrequency)) <= Number(adConfig.homepageMaxAds || 3);

            return (
              <React.Fragment key={post.id || index}>
                <div 
                  onClick={() => navigate(postPath(post), { state: { job: post } })}
                  className="bg-white shadow-sm rounded-sm p-4 h-full flex flex-col justify-between transition-all cursor-pointer hover:bg-slate-50/80"
                >
                  <div>
                    {/* Row 1 */}
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <h3 className="font-semibold text-base text-slate-900 hover:text-[#1E3B8B] line-clamp-1">
                          {post.title}
                        </h3>
                        {companyName && (
                          <p className="text-sm text-slate-500 line-clamp-1">{companyName}</p>
                        )}
                      </div>
                      <button 
                        onClick={(e) => toggleSave(e, post.id)}
                        className="text-slate-300 hover:text-slate-600 shrink-0 p-1"
                      >
                        <Bookmark size={20} className={isSaved ? "fill-[#1E3B8B] text-[#1E3B8B]" : "text-slate-300"} />
                      </button>
                    </div>

                    {/* Row 2 */}
                    {(locationText || jobType) && (
                      <div className="flex items-center gap-3 text-sm text-slate-500 mb-3">
                        {locationText && (
                          <div className="flex items-center gap-1">
                            <MapPin size={14} className="shrink-0" />
                            <span className="line-clamp-1">{locationText}</span>
                          </div>
                        )}
                        {locationText && jobType && (
                          <>
                            <span>•</span>
                            <div className="flex items-center gap-1">
                              <Briefcase size={14} className="shrink-0" />
                              <span className="line-clamp-1">{jobType}</span>
                            </div>
                          </>
                        )}
                        {!locationText && jobType && (
                          <div className="flex items-center gap-1">
                            <Briefcase size={14} className="shrink-0" />
                            <span className="line-clamp-1">{jobType}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Row 3 */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    {salaryText ? (
                      <span className="bg-slate-100 text-slate-700 text-xs font-medium px-2 py-1 rounded-sm">
                        {salaryText}
                      </span>
                    ) : (
                      <div />
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(postPath(post), { state: { job: post } });
                      }}
                      className="text-xs font-semibold px-3 py-1.5 rounded-sm bg-[#1E3B8B] text-white hover:bg-[#162d6e] shadow-sm transition-all"
                    >
                      Easy Apply
                    </button>
                  </div>
                </div>

                {/* In-feed ad injection with CORRECT field names */}
                {showInFeedAd && (
                  <div className="md:col-span-2">
                    <AdUnit
                      key={`home-ad-${index}`}
                      slot={`homepage-infeed-${index}`}
                      label="Advertisement"
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {!loading && filteredPosts.length > 0 && totalPages > 1 && (
        <div className="mt-6 mb-6">
          <div className="flex items-center justify-center flex-wrap gap-1.5">
            <button
              onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
              className={`min-w-[40px] min-h-[40px] px-3 flex items-center justify-center text-sm font-medium rounded-sm bg-white text-slate-700 border border-slate-200 shadow-sm transition-all ${currentPage === 1 ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-50'}`}
            >
              Prev
            </button>

            {getPageNumbers().map((p, idx) => {
              if (p === '...') {
                return (
                  <span key={`ellipsis-${idx}`} className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 text-sm">
                    …
                  </span>
                );
              }
              const pageNum = Number(p);
              const isActive = currentPage === pageNum;
              return (
                <button
                  key={`page-${pageNum}`}
                  onClick={() => setCurrentPage(pageNum)}
                  className={`min-w-[40px] min-h-[40px] flex items-center justify-center text-sm font-semibold rounded-sm shadow-sm transition-all ${
                    isActive
                      ? 'bg-[#1E3B8B] text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pageNum}
                </button>
              );
            })}

            <button
              onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages}
              className={`min-w-[40px] min-h-[40px] px-3 flex items-center justify-center text-sm font-medium rounded-sm bg-white text-slate-700 border border-slate-200 shadow-sm transition-all ${currentPage === totalPages ? 'opacity-50 cursor-not-allowed' : 'hover:bg-slate-50'}`}
            >
              Next
            </button>
          </div>
          <p className="text-xs text-slate-500 text-center mt-2">Page {currentPage} of {totalPages}</p>
        </div>
      )}

          <AdUnit slot="homepage-bottom" label="Advertisement" />
        </div>

        <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white border border-slate-200 shadow-sm rounded-sm p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E3B8B] border-b-2 border-[#E8B736] pb-2 mb-3">
              Quick Links &amp; Tools
            </h3>
            <ul className="space-y-1 text-sm">
              <li>
                <Link to="/jobs" className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors">
                  <span>All Jobs &amp; Vacancies</span>
                  <ChevronRight size={14} className="text-slate-400" />
                </Link>
              </li>
              <li>
                <Link to="/blog" className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors">
                  <span>Career Blog &amp; Guides</span>
                  <ChevronRight size={14} className="text-slate-400" />
                </Link>
              </li>
              <li>
                <Link to="/documents/cv" className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors">
                  <span>CV Builder</span>
                  <ChevronRight size={14} className="text-slate-400" />
                </Link>
              </li>
              <li>
                <Link to="/documents/proposal" className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors">
                  <span>Proposal Builder</span>
                  <ChevronRight size={14} className="text-slate-400" />
                </Link>
              </li>
              <li>
                <Link to="/documents/business-plan" className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors">
                  <span>Business Plan Builder</span>
                  <ChevronRight size={14} className="text-slate-400" />
                </Link>
              </li>
              <li>
                <Link to="/saved" className="flex items-center justify-between py-1.5 px-2 rounded-sm text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3B8B] font-medium transition-colors">
                  <span>Saved Opportunities</span>
                  <ChevronRight size={14} className="text-slate-400" />
                </Link>
              </li>
            </ul>
          </div>
          <Sidebar />
        </aside>
      </div>
    </div>
  );
};

export default HomePage;
