import { NextResponse } from 'next/server';
import puppeteer from 'puppeteer';

export async function POST(req: Request) {
  try {
    const { token, handle } = await req.json();
    
    if (!token || !handle) {
      return NextResponse.json({ error: 'Missing token or handle' }, { status: 400 });
    }

    console.log(`Starting sync for @${handle}...`);

    // Launch puppeteer in headless mode
    const browser = await puppeteer.launch({ 
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'] 
    });
    const page = await browser.newPage();

    // Set the auth cookie
    await page.setCookie({
      name: 'auth_token',
      value: token,
      domain: '.x.com',
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'None'
    });

    // Go to the user's profile, specifically the "Posts and Replies" tab to get maximum density
    await page.goto(`https://x.com/${handle}/with_replies`, { waitUntil: 'networkidle2' });

    // Wait for the timeline to load tweets
    try {
      await page.waitForSelector('article[data-testid="tweet"]', { timeout: 15000 });
    } catch (e) {
      console.warn("Could not find tweets, maybe the account has none or the token is invalid.");
      await browser.close();
      return NextResponse.json({ error: 'Could not load profile. Check if token and handle are correct.' }, { status: 400 });
    }

    // Scrape profile info (Name and Avatar)
    const profileInfo = await page.evaluate(() => {
      let name = '';
      let avatar = '';
      try {
        const nameEl = document.querySelector('div[data-testid="UserName"] span');
        if (nameEl && nameEl.textContent) name = nameEl.textContent;
        const imgEl = document.querySelector('a[href$="/photo"] img') || document.querySelector('img[alt*="Profile"]');
        if (imgEl) avatar = (imgEl as HTMLImageElement).src;
      } catch (e) {}
      return { name, avatar };
    });

    // X (Twitter) uses a "Virtualized List" for the timeline, meaning tweets are 
    // removed from the DOM as you scroll past them to save memory. 
    // We must collect the dates *during* the scroll loop, not just at the end.
    const allExtractedDates = new Set<string>();

    for (let i = 0; i < 15; i++) {
      // 1. Collect whatever is currently on screen
      const datesOnScreen = await page.evaluate(() => {
        const timeElements = document.querySelectorAll('time');
        const dates: string[] = [];
        timeElements.forEach((el) => {
          const datetime = el.getAttribute('datetime');
          // Only grab actual tweet timestamps (ignores "Joined Date")
          if (datetime && datetime.includes('T') && datetime.includes('Z')) {
            dates.push(datetime);
          }
        });
        return dates;
      });

      // Add them to our Set (handles duplicates automatically)
      datesOnScreen.forEach(d => allExtractedDates.add(d));

      // 2. Scroll down by a fixed amount to trigger the next batch
      await page.evaluate(() => window.scrollBy(0, 1200));
      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    await browser.close();

    // Process dates into a map of { 'YYYY-MM-DD': count }
    const postsMap: Record<string, number> = {};
    allExtractedDates.forEach(isoString => {
      const date = isoString.split('T')[0];
      postsMap[date] = (postsMap[date] || 0) + 1;
    });

    const result = Object.keys(postsMap).map(date => ({
      date,
      count: postsMap[date]
    }));

    return NextResponse.json({ 
      success: true, 
      data: result,
      profile: profileInfo 
    });
  } catch (error: any) {
    console.error("Sync error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
