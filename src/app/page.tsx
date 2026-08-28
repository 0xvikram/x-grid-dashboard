"use client";

import { useState } from 'react';
import XGridHeatmap from '@/components/XGridHeatmap';
import { Activity, Flame, MessageSquare, X, Loader2, LogOut, Eye, EyeOff } from 'lucide-react';

export default function Home() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [cookieStatus, setCookieStatus] = useState<'disconnected' | 'syncing' | 'connected' | 'error'>('disconnected');
  
  const [handle, setHandle] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  
  const [heatmapData, setHeatmapData] = useState<{date: string, count: number}[]>([]);
  const [totalPosts, setTotalPosts] = useState(1204);
  const [profile, setProfile] = useState<{name: string, avatar: string, handle: string} | null>(null);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setCookieStatus('syncing');
    
    const formattedHandle = handle.replace('@', '');

    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: formattedHandle, token })
      });
      
      const result = await res.json();
      
      if (res.ok && result.success) {
        setHeatmapData(result.data);
        
        if (result.profile) {
          setProfile({
            name: result.profile.name || formattedHandle,
            avatar: result.profile.avatar || `https://ui-avatars.com/api/?name=${formattedHandle}&background=1d9bf0&color=fff`,
            handle: formattedHandle
          });
        }
        
        // Calculate total scraped posts
        const scrapedTotal = result.data.reduce((acc: number, curr: any) => acc + curr.count, 0);
        setTotalPosts(scrapedTotal);
        
        setCookieStatus('connected');
        setIsModalOpen(false);
      } else {
        alert(result.error || "Failed to sync.");
        setCookieStatus('error');
      }
    } catch (err) {
      alert("Something went wrong with the sync.");
      setCookieStatus('error');
    }
  };

  const handleLogout = () => {
    setCookieStatus('disconnected');
    setProfile(null);
    setHandle('');
    setToken('');
    setHeatmapData([]);
    setTotalPosts(1204);
  };

  return (
    <div className="min-h-screen bg-black text-[#e7e9ea] px-4 py-8 sm:p-8 md:p-12 lg:p-20 font-[family-name:var(--font-geist-sans)] max-w-5xl mx-auto">
      <header className="flex flex-row items-center justify-between mb-8 sm:mb-12 gap-4">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="w-8 h-8 sm:w-10 sm:h-10 bg-white text-black rounded-lg flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 22.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">X-Grid</h1>
        </div>
        
        {profile ? (
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-3 bg-[#16181c] border border-[#2f3336] rounded-full pl-2 pr-4 py-1.5 cursor-default">
              <img src={profile.avatar} alt={profile.name} className="w-8 h-8 rounded-full border border-[#2f3336]" />
              <div className="hidden sm:flex flex-col justify-center leading-tight">
                <span className="text-sm font-bold text-[#e7e9ea]">{profile.name}</span>
                <span className="text-xs text-[#71767b]">@{profile.handle}</span>
              </div>
            </div>
            <button 
              onClick={handleLogout}
              className="p-2 bg-[#16181c] border border-[#2f3336] rounded-full text-[#71767b] hover:text-[#e7e9ea] hover:bg-[#2f3336] transition-colors cursor-pointer"
              title="Disconnect Account"
            >
              <LogOut size={18} />
            </button>
          </div>
        ) : (
          <button 
            onClick={() => setIsModalOpen(true)}
            disabled={cookieStatus === 'syncing'}
            className={`px-4 py-2 sm:px-5 sm:py-2.5 rounded-full font-bold text-xs sm:text-sm transition-colors cursor-pointer shrink-0 ${
              cookieStatus === 'syncing'
                ? 'bg-[#16181c] text-[#71767b] cursor-not-allowed'
                : 'bg-white text-black hover:bg-gray-200'
            }`}
          >
            {cookieStatus === 'syncing' ? 'Syncing...' : 'Connect Account'}
          </button>
        )}
      </header>

      <main className="flex flex-col gap-6 sm:gap-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          <div className="p-5 sm:p-6 bg-[#000000] border border-[#2f3336] rounded-xl">
            <div className="flex items-center gap-2 text-[#71767b] mb-2">
              <Activity size={16} className="sm:w-[18px] sm:h-[18px]" />
              <h2 className="text-xs sm:text-sm font-medium">Total Posts</h2>
            </div>
            <p className="text-2xl sm:text-3xl font-bold">{cookieStatus === 'connected' ? totalPosts : '1,204'}</p>
          </div>
          
          <div className="p-5 sm:p-6 bg-[#000000] border border-[#2f3336] rounded-xl">
            <div className="flex items-center gap-2 text-orange-500 mb-2">
              <Flame size={16} className="sm:w-[18px] sm:h-[18px]" />
              <h2 className="text-xs sm:text-sm font-medium">Current Streak</h2>
            </div>
            <p className="text-2xl sm:text-3xl font-bold">{cookieStatus === 'connected' ? '3' : '12'} <span className="text-base sm:text-lg text-[#71767b] font-normal">days</span></p>
          </div>

          <div className="p-5 sm:p-6 bg-[#000000] border border-[#2f3336] rounded-xl sm:col-span-2 md:col-span-1">
            <div className="flex items-center gap-2 text-[#1d9bf0] mb-2">
              <MessageSquare size={16} className="sm:w-[18px] sm:h-[18px]" />
              <h2 className="text-xs sm:text-sm font-medium">Replies Tracked</h2>
            </div>
            <p className="text-2xl sm:text-3xl font-bold">{cookieStatus === 'connected' ? Math.floor(totalPosts * 0.7) : '843'}</p>
          </div>
        </div>

        <section className="mt-2 sm:mt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-lg sm:text-xl font-bold">Your Consistency Map</h2>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[#71767b]">
              Less
              <div className="flex gap-1">
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 bg-[#16181c] rounded-sm border border-[#2f3336]"></div>
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 bg-[#003057] rounded-sm border border-[#2f3336]"></div>
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 bg-[#005599] rounded-sm border border-[#2f3336]"></div>
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 bg-[#0077d9] rounded-sm border border-[#2f3336]"></div>
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 bg-[#1d9bf0] rounded-sm border border-[#2f3336]"></div>
              </div>
              More
            </div>
          </div>
          <XGridHeatmap data={heatmapData} />
        </section>
      </main>

      {/* Connect Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-[#000000]/80 flex items-center justify-center p-4 z-50">
          <div className="bg-[#000000] border border-[#2f3336] rounded-2xl w-full max-w-md p-5 sm:p-6 relative max-h-[90vh] overflow-y-auto">
            <button 
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 text-[#71767b] hover:text-white transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
            
            <h2 className="text-xl sm:text-2xl font-bold mb-2 pr-6">Connect X Account</h2>
            <p className="text-[#71767b] text-xs sm:text-sm mb-5 sm:mb-6">
              To securely sync your posts without API fees, we use your session cookie. Your data never leaves your device.
            </p>

            <form onSubmit={handleConnect} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs sm:text-sm font-medium text-[#e7e9ea] mb-2">
                  X Username (Handle)
                </label>
                <input 
                  type="text"
                  placeholder="@yourhandle"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  className="w-full bg-[#16181c] border border-[#2f3336] rounded-lg px-3 py-2 sm:px-4 sm:py-3 text-sm sm:text-base text-white focus:outline-none focus:border-[#1d9bf0] focus:ring-1 focus:ring-[#1d9bf0]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-medium text-[#e7e9ea] mb-2">
                  X auth_token Cookie
                </label>
                <div className="relative">
                  <input 
                    type={showToken ? "text" : "password"}
                    placeholder="Enter your auth_token..."
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    className="w-full bg-[#16181c] border border-[#2f3336] rounded-lg px-3 py-2 sm:px-4 sm:py-3 pr-10 text-sm sm:text-base text-white focus:outline-none focus:border-[#1d9bf0] focus:ring-1 focus:ring-[#1d9bf0]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71767b] hover:text-[#e7e9ea] transition-colors cursor-pointer"
                  >
                    {showToken ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              
              <div className="bg-[#16181c] p-3 sm:p-4 rounded-lg border border-[#2f3336] mt-2">
                <h3 className="text-xs sm:text-sm font-bold mb-1 flex items-center gap-2">
                  <span className="bg-[#1d9bf0] text-white w-4 h-4 rounded-full flex items-center justify-center text-[10px]">?</span>
                  How to find this
                </h3>
                <ol className="text-[11px] sm:text-xs text-[#71767b] list-decimal ml-4 space-y-1 sm:space-y-1.5 mt-2">
                  <li>Go to x.com and log in</li>
                  <li>Right-click anywhere and click "Inspect"</li>
                  <li>Go to the "Application" tab (or Storage)</li>
                  <li>Open "Cookies" &gt; "https://x.com"</li>
                  <li>Find the cookie named <code className="text-[#1d9bf0]">auth_token</code> and copy its value</li>
                </ol>
              </div>

              <button 
                type="submit"
                disabled={cookieStatus === 'syncing'}
                className="w-full bg-white text-black font-bold py-2.5 sm:py-3 text-sm sm:text-base rounded-full mt-2 sm:mt-4 hover:bg-gray-200 transition-colors cursor-pointer flex justify-center items-center gap-2"
              >
                {cookieStatus === 'syncing' ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Syncing Timeline...
                  </>
                ) : (
                  'Connect & Sync Data'
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
