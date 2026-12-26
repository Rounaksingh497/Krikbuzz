/* =========================================================================
       KRIKBUZZ LIVE v2 — Realistic Broadcast Cricket Match Centre
       Single-file state store + BroadcastChannel('krikbuzz-live-v2')
       ========================================================================= */

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      if (typeof module !== 'undefined') module.exports = {};
      return;
    }

    const STORAGE_KEY = 'krikbuzz_live_v2_state';
    const AUTH_KEY = 'krikbuzz_live_v2_token';
    const AI_CFG_KEY = 'krikbuzz_live_v2_ai_cfg';
    const REMIND_KEY = 'krikbuzz_live_v2_reminders';
    const NEWS_PREFIX = 'krikbuzz_news_';
    const TODAY_DATE = '2026-12-24';

    const bc = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel('krikbuzz-live-v2') : null;
    const safeStorage = {
      get(key) {
        try { return window.localStorage.getItem(key); } catch { return null; }
      },
      set(key, value) {
        try { window.localStorage.setItem(key, value); return true; } catch { return false; }
      },
      remove(key) {
        try { window.localStorage.removeItem(key); return true; } catch { return false; }
      }
    };

    // Stylized SVG team monograms
    const TEAM_COLORS = {
      IND: { bg: '#1D4ED8', fg: '#FFFFFF', ring: '#60A5FA', label: 'IND' },
      'IND-W': { bg: '#1D4ED8', fg: '#FFFFFF', ring: '#38BDF8', label: 'INW' },
      SL: { bg: '#1E3A8A', fg: '#FBBF24', ring: '#F59E0B', label: 'SL' },
      AUS: { bg: '#065F46', fg: '#FBBF24', ring: '#10B981', label: 'AUS' },
      NZ: { bg: '#111827', fg: '#E2E8F0', ring: '#94A3B8', label: 'NZ' },
      ENG: { bg: '#1E3A8A', fg: '#F87171', ring: '#EF4444', label: 'ENG' },
      SA: { bg: '#047857', fg: '#FDE047', ring: '#34D399', label: 'SA' },
      'SA-W': { bg: '#047857', fg: '#FDE047', ring: '#34D399', label: 'SAW' },
      ZIM: { bg: '#B91C1C', fg: '#FDE047', ring: '#EF4444', label: 'ZIM' },
      MAN: { bg: '#881337', fg: '#FDE68A', ring: '#FB7185', label: 'MAN' },
      SKM: { bg: '#3730A3', fg: '#E0E7FF', ring: '#818CF8', label: 'SKM' }
    };

    function teamBadgeSvg(code, size = 'md') {
      const c = TEAM_COLORS[code] || { bg: '#334155', fg: '#FFFFFF', ring: '#64748B', label: (code || '?').slice(0, 3) };
      const dim = size === 'sm' ? 'w-6 h-6 text-[8px]' : (size === 'lg' ? 'w-10 h-10 text-xs' : 'w-8 h-8 text-[10px]');
      return `<span class="${dim} rounded-full inline-flex items-center justify-center font-black tracking-tighter shrink-0 border" style="background:${c.bg};color:${c.fg};border-color:${c.ring}" aria-hidden="true">${c.label}</span>`;
    }

    function hashSimple(str) {
      let h = 5381;
      for (let i = 0; i < str.length; i++) h = ((h << 5) + h) + str.charCodeAt(i);
      return 'h_' + (h >>> 0).toString(16);
    }

    function escapeHtml(s) {
      return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
    }

    // ==================== PRE-SEEDED SQUADS & MATCHES (DEC 24, 2026) ====================
    const LIVE_SQUADS = {
      demo: {
        IND: {
          batters: ['Abhishek Sharma', 'Vaibhav Sooryavanshi', 'Ishan Kishan', 'Shreyas Iyer', 'Tilak Varma', 'Naman Dhir', 'Shivam Dube', 'Axar Patel', 'Arshdeep Singh', 'Varun Chakaravarthy', 'Prince Yadav'],
          bowlers: ['Arshdeep Singh', 'Prince Yadav', 'Axar Patel', 'Varun Chakaravarthy', 'Shivam Dube']
        },
        SL: {
          batters: ['Pathum Nissanka', 'Lahiru Udara', 'Kusal Mendis', 'Kamindu Mendis', 'Dasun Shanaka', 'Janith Liyanage', 'Chamindu Wickramasinghe', 'Maheesh Theekshana', 'Tharindu Rathnayake', 'Nuwan Thushara', 'Eshan Malinga'],
          bowlers: ['Nuwan Thushara', 'Maheesh Theekshana', 'Eshan Malinga', 'Tharindu Rathnayake', 'Dasun Shanaka']
        }
      },
      'vht-man-skm': {
        MAN: {
          batters: ['K. Priyojit', 'L. Keishangbam', 'M. Singh', 'P. Singh', 'N. Johnson', 'K. Meitei', 'R. Singh'],
          bowlers: ['K. Bishworjit', 'R. Singh', 'L. Kishan', 'P. Meitei', 'S. Singh']
        },
        SKM: {
          batters: ['A. Limboo', 'P. Chettri', 'N. Rai', 'A. Thapa', 'S. Pradhan', 'L. Gurung', 'M. Tamang'],
          bowlers: ['L. Gurung', 'P. Lepcha', 'S. Subba', 'A. Thapa', 'R. Rai']
        }
      }
    };

    const PAST_MATCHES = [
      {
        id: 'ind-sl-1t20i', status: 'past', format: 'T20I',
        series: 'Sri Lanka Tour of India 2026', title: 'IND vs SL — 1st T20I',
        venue: 'Niranjan Shah Stadium, Rajkot', dateText: 'Dec 22, 2026',
        teams: ['SL', 'IND'],
        scores: { SL: '168/8 (20.0)', IND: '169/5 (16.3)' },
        result: 'India won by 5 wickets (21 balls left)',
        highlights: [
          'Kamindu Mendis smashed 58 off 26 balls (SR 223.1) to lift SL to 168/8.',
          'Axar Patel produced a decisive spell of 4/26 in his four overs.',
          'Abhishek Sharma (48 off 19) & Ishan Kishan (41 off 22) powered India home in 16.3 overs.'
        ],
        innings: [
          {
            team: 'SL', score: '168/8', overs: '20.0', crr: '8.40', extras: '3 (b 2, lb 1)',
            batters: [
              { name: 'Pathum Nissanka', r: 1, b: 5, f: 0, s: 0, sr: '20.0', out: 'b Axar' },
              { name: 'Lahiru Udara', r: 45, b: 35, f: 6, s: 0, sr: '128.6', out: 'c Kishan b Prince Yadav' },
              { name: 'Kusal Mendis (c/wk)', r: 0, b: 2, f: 0, s: 0, sr: '0.0', out: 'lbw b Axar' },
              { name: 'Kamindu Mendis', r: 58, b: 26, f: 5, s: 4, sr: '223.1', out: 'c Tilak b Varun' },
              { name: 'Dasun Shanaka', r: 9, b: 11, f: 1, s: 0, sr: '81.8', out: 'b Axar' },
              { name: 'Janith Liyanage', r: 27, b: 17, f: 0, s: 3, sr: '158.8', out: 'c Dube b Naman Dhir' },
              { name: 'Chamindu Wickramasinghe', r: 10, b: 14, f: 1, s: 0, sr: '71.4', out: 'b Axar' },
              { name: 'Tharindu Rathnayake', r: 15, b: 11, f: 2, s: 0, sr: '136.4', out: 'not out' }
            ],
            bowlers: [
              { name: 'Axar Patel', o: '4.0', m: 0, r: 26, w: 4, econ: '6.50' },
              { name: 'Naman Dhir', o: '3.0', m: 0, r: 24, w: 1, econ: '8.00' },
              { name: 'Varun Chakaravarthy', o: '4.0', m: 0, r: 34, w: 1, econ: '8.50' },
              { name: 'Prince Yadav', o: '4.0', m: 0, r: 38, w: 1, econ: '9.50' },
              { name: 'Arshdeep Singh', o: '4.0', m: 0, r: 36, w: 0, econ: '9.00' }
            ],
            fow: ['1-5', '2-6', '3-92', '4-110', '5-124', '6-148', '7-156', '8-168']
          },
          {
            team: 'IND', score: '169/5', overs: '16.3', crr: '10.24', extras: '4 (wd 4)',
            batters: [
              { name: 'Vaibhav Sooryavanshi', r: 23, b: 9, f: 2, s: 2, sr: '255.6', out: 'c Nissanka b Thushara' },
              { name: 'Abhishek Sharma', r: 48, b: 19, f: 4, s: 4, sr: '252.6', out: 'c Kamindu b Theekshana' },
              { name: 'Ishan Kishan (wk)', r: 41, b: 22, f: 5, s: 2, sr: '186.4', out: 'b Eshan Malinga' },
              { name: 'Shreyas Iyer (c)', r: 2, b: 3, f: 0, s: 0, sr: '66.7', out: 'lbw b Theekshana' },
              { name: 'Tilak Varma', r: 21, b: 22, f: 2, s: 0, sr: '95.5', out: 'c Shanaka b Rathnayake' },
              { name: 'Naman Dhir', r: 30, b: 24, f: 2, s: 1, sr: '125.0', out: 'not out' }
            ],
            bowlers: [
              { name: 'Nuwan Thushara', o: '3.3', m: 0, r: 41, w: 1, econ: '11.71' },
              { name: 'Maheesh Theekshana', o: '4.0', m: 0, r: 32, w: 2, econ: '8.00' },
              { name: 'Eshan Malinga', o: '4.0', m: 0, r: 45, w: 1, econ: '11.25' },
              { name: 'Tharindu Rathnayake', o: '3.0', m: 0, r: 29, w: 1, econ: '9.67' },
              { name: 'Dasun Shanaka', o: '2.0', m: 0, r: 22, w: 0, econ: '11.00' }
            ],
            fow: ['1-57 (2.5)', '2-115 (7.6)', '3-117 (8.3)', '4-121 (9.4)', '5-149 (14.4)']
          }
        ]
      },
      {
        id: 'indw-saw-3odi', status: 'past', format: 'W-ODI',
        series: 'India Women Tour of SA 2026', title: 'IND-W vs SA-W — 3rd ODI',
        venue: 'Mangaung Oval, Bloemfontein', dateText: 'Dec 22, 2026',
        teams: ['IND-W', 'SA-W'],
        scores: { 'IND-W': '378/5 (50.0)', 'SA-W': '224 (38.3)' },
        result: 'India Women won by 154 runs (Series 3–0)',
        highlights: [
          'India Women piled up a mammoth 378/5 to cap a dominant 3–0 ODI series sweep.',
          'Anneke Bosch fought back with 65 for SA-W alongside Marizanne Kapp (37).',
          'Shafali Verma broke the middle order with a multi-wicket burst while Richa Ghosh excelled behind the stumps.'
        ],
        innings: [
          {
            team: 'IND-W', score: '378/5', overs: '50.0', crr: '7.56', extras: '14 (wd 10, lb 4)',
            batters: [
              { name: 'Smriti Mandhana', r: 102, b: 84, f: 13, s: 2, sr: '121.4', out: 'c Wolvaardt b Kapp' },
              { name: 'Shafali Verma', r: 74, b: 56, f: 9, s: 3, sr: '132.1', out: 'b Mlaba' },
              { name: 'Harmanpreet Kaur (c)', r: 88, b: 71, f: 10, s: 2, sr: '123.9', out: 'not out' },
              { name: 'Richa Ghosh (wk)', r: 54, b: 33, f: 6, s: 3, sr: '163.6', out: 'c Bosch b Khaka' }
            ],
            bowlers: [
              { name: 'Marizanne Kapp', o: '10.0', m: 0, r: 66, w: 1, econ: '6.60' },
              { name: 'Ayabonga Khaka', o: '10.0', m: 0, r: 78, w: 1, econ: '7.80' },
              { name: 'Nonkululeko Mlaba', o: '10.0', m: 0, r: 72, w: 1, econ: '7.20' }
            ],
            fow: ['1-145', '2-220', '3-305']
          },
          {
            team: 'SA-W', score: '224', overs: '38.3', crr: '5.82', extras: '9 (wd 7, lb 2)',
            batters: [
              { name: 'Laura Wolvaardt (c)', r: 8, b: 14, f: 1, s: 0, sr: '57.1', out: 'c Ghosh b Renuka' },
              { name: 'Alexandra Candler', r: 37, b: 49, f: 5, s: 0, sr: '75.5', out: 'b Deepti' },
              { name: 'Anneke Bosch', r: 65, b: 62, f: 8, s: 1, sr: '104.8', out: 'c Harmanpreet b Shafali' },
              { name: 'Marizanne Kapp', r: 37, b: 34, f: 4, s: 0, sr: '108.8', out: 'lbw b Shafali' },
              { name: 'Yasmeen Khan', r: 28, b: 31, f: 3, s: 0, sr: '90.3', out: 'st Ghosh b Deepti' }
            ],
            bowlers: [
              { name: 'Shafali Verma', o: '6.3', m: 0, r: 34, w: 3, econ: '5.23' },
              { name: 'Deepti Sharma', o: '9.0', m: 1, r: 42, w: 2, econ: '4.67' },
              { name: 'Renuka Singh', o: '7.0', m: 0, r: 38, w: 2, econ: '5.43' }
            ],
            fow: ['1-14', '2-86', '3-148', '4-184', '10-224']
          }
        ]
      },
      {
        id: 'ind-sl-3odi', status: 'past', format: 'ODI',
        series: 'Sri Lanka Tour of India 2026', title: 'IND vs SL — 3rd ODI',
        venue: 'Narendra Modi Stadium, Ahmedabad', dateText: 'Dec 19, 2026',
        teams: ['SL', 'IND'],
        scores: { SL: '311/5 (50.0)', IND: '314/1 (47.2)' },
        result: 'India won by 9 wickets (16 balls left) · Won series 2–1',
        highlights: [
          'Shubman Gill (172* off 157, 22x4, 3x6) and Virat Kohli (107* off 111) forged an unbroken 273-run stand.',
          'Kusal Mendis struck a fluent 108 off 113 to anchor Sri Lanka to 311/5.',
          'India wrapped up the ODI series 2–1 with 16 balls to spare in front of a packed Ahmedabad crowd.'
        ],
        innings: [
          {
            team: 'SL', score: '311/5', overs: '50.0', crr: '6.22', extras: '11 (wd 8, lb 3)',
            batters: [
              { name: 'Pathum Nissanka', r: 63, b: 72, f: 7, s: 1, sr: '87.5', out: 'c Gill b Jadeja' },
              { name: 'Kusal Mendis (c/wk)', r: 108, b: 113, f: 8, s: 2, sr: '95.6', out: 'b Bumrah' },
              { name: 'Kamindu Mendis', r: 20, b: 22, f: 2, s: 0, sr: '90.9', out: 'c Kohli b Bumrah' }
            ],
            bowlers: [
              { name: 'Jasprit Bumrah', o: '10.0', m: 1, r: 48, w: 2, econ: '4.80' },
              { name: 'Ravindra Jadeja', o: '10.0', m: 0, r: 54, w: 2, econ: '5.40' }
            ],
            fow: ['1-118', '2-210', '3-252']
          },
          {
            team: 'IND', score: '314/1', overs: '47.2', crr: '6.63', extras: '10 (wd 6, lb 4)',
            batters: [
              { name: 'Rohit Sharma', r: 25, b: 16, f: 5, s: 0, sr: '156.3', out: 'c Mendis b Asitha' },
              { name: 'Shubman Gill', r: 172, b: 157, f: 22, s: 3, sr: '109.6', out: 'not out' },
              { name: 'Virat Kohli', r: 107, b: 111, f: 9, s: 0, sr: '96.4', out: 'not out' }
            ],
            bowlers: [
              { name: 'Asitha Fernando', o: '9.0', m: 0, r: 54, w: 1, econ: '6.00' },
              { name: 'Wanindu Hasaranga', o: '10.0', m: 0, r: 64, w: 0, econ: '6.40' }
            ],
            fow: ['1-41 (4.5)']
          }
        ]
      },
      {
        id: 'sa-eng-1test', status: 'past', format: 'TEST',
        series: 'England Tour of South Africa 2026', title: 'SA vs ENG — 1st Test',
        venue: 'DP World Wanderers Stadium, Johannesburg', dateText: 'Dec 17–20, 2026',
        teams: ['ENG', 'SA'],
        scores: { ENG: '372 & 328/8d', SA: '150 & 332' },
        result: 'England won by 218 runs (ENG lead 1–0)',
        highlights: [
          'Ben Duckett (94) and Emilio Gay (84) set up England’s imposing 372 in the first innings.',
          'Marques Ackerman’s gritty 124 delayed the inevitable as South Africa fell 218 runs short.',
          'England take a commanding 1–0 lead into the Centurion Boxing Day 2nd Test.'
        ],
        innings: [
          {
            team: 'ENG', score: '372 & 328/8d', overs: '93.2 / 72.0', crr: '4.23', extras: '16',
            batters: [
              { name: 'Ben Duckett', r: 94, b: 112, f: 14, s: 1, sr: '83.9', out: 'c Rickelton b Nortje' },
              { name: 'Emilio Gay', r: 84, b: 148, f: 11, s: 0, sr: '56.8', out: 'lbw b Harmer' },
              { name: 'Asa Tribe', r: 56, b: 92, f: 7, s: 0, sr: '60.9', out: 'b Nortje' },
              { name: 'Ollie Robinson', r: 47, b: 58, f: 6, s: 1, sr: '81.0', out: 'not out' }
            ],
            bowlers: [
              { name: 'Anrich Nortje', o: '21.2', m: 3, r: 78, w: 4, econ: '3.66' },
              { name: 'Simon Harmer', o: '24.0', m: 5, r: 69, w: 3, econ: '2.88' }
            ],
            fow: ['1-142', '2-238', '3-312']
          },
          {
            team: 'SA', score: '150 & 332', overs: '50.5 / 92.2', crr: '3.36', extras: '12',
            batters: [
              { name: 'Marques Ackerman', r: 124, b: 201, f: 16, s: 1, sr: '61.7', out: '2nd inn · c Duckett' },
              { name: 'Ryan Rickelton', r: 40, b: 64, f: 6, s: 0, sr: '62.5', out: '2nd inn · lbw' }
            ],
            bowlers: [
              { name: 'England Pace Attack', o: '92.2', m: 16, r: 320, w: 10, econ: '3.47' }
            ],
            fow: ['10-150 (1st inn)', '10-332 (2nd inn)']
          }
        ]
      },
      {
        id: 'ind-sl-2odi', status: 'past', format: 'ODI',
        series: 'Sri Lanka Tour of India 2026', title: 'IND vs SL — 2nd ODI',
        venue: 'M. Chinnaswamy Stadium, Bengaluru', dateText: 'Dec 16, 2026',
        teams: ['IND', 'SL'],
        scores: { IND: '397/8 (50.0)', SL: '301 (39.4)' },
        result: 'India won by 96 runs',
        highlights: [
          'India racked up 397/8 in a Bengaluru run-fest to level the series 1–1.',
          'Sri Lanka came out swinging at over 7.5 RPO before losing wickets in clusters.',
          'Comprehensive 96-run victory set up the Ahmedabad decider.'
        ],
        innings: [
          {
            team: 'IND', score: '397/8', overs: '50.0', crr: '7.94', extras: '15',
            batters: [{ name: 'India Top Order', r: 245, b: 192, f: 28, s: 9, sr: '127.6', out: 'aggregate' }],
            bowlers: [{ name: 'SL Bowlers', o: '50.0', m: 0, r: 397, w: 8, econ: '7.94' }],
            fow: ['8-397 (50.0)']
          },
          {
            team: 'SL', score: '301', overs: '39.4', crr: '7.59', extras: '12',
            batters: [{ name: 'SL Lineup', r: 289, b: 238, f: 30, s: 11, sr: '121.4', out: 'all out' }],
            bowlers: [{ name: 'IND Bowlers', o: '39.4', m: 1, r: 301, w: 10, econ: '7.59' }],
            fow: ['10-301 (39.4)']
          }
        ]
      },
      {
        id: 'ind-sl-1odi', status: 'past', format: 'ODI',
        series: 'Sri Lanka Tour of India 2026', title: 'IND vs SL — 1st ODI',
        venue: 'ACA-VDCA Stadium, Visakhapatnam', dateText: 'Dec 13, 2026',
        teams: ['IND', 'SL'],
        scores: { IND: '340 (49.5)', SL: '345/4 (42.1)' },
        result: 'Sri Lanka won by 6 wickets (47 balls left)',
        highlights: [
          'Sri Lanka stunned India in Vizag by chasing 341 with 47 balls to spare.',
          'Relentless powerplay hitting left India’s bowlers searching for answers.',
          'SL grabbed an early 1–0 lead in the three-match ODI series.'
        ],
        innings: [
          {
            team: 'IND', score: '340', overs: '49.5', crr: '6.82', extras: '9',
            batters: [{ name: 'India Lineup', r: 331, b: 299, f: 34, s: 7, sr: '110.7', out: 'all out' }],
            bowlers: [{ name: 'SL Attack', o: '49.5', m: 1, r: 340, w: 10, econ: '6.82' }],
            fow: ['10-340 (49.5)']
          },
          {
            team: 'SL', score: '345/4', overs: '42.1', crr: '8.18', extras: '11',
            batters: [{ name: 'SL Top Order', r: 334, b: 253, f: 38, s: 12, sr: '132.0', out: 'chased' }],
            bowlers: [{ name: 'IND Attack', o: '42.1', m: 0, r: 345, w: 4, econ: '8.18' }],
            fow: ['4-345 (42.1)']
          }
        ]
      },
      {
        id: 'indw-saw-2odi', status: 'past', format: 'W-ODI',
        series: 'India Women Tour of SA 2026', title: 'IND-W vs SA-W — 2nd ODI',
        venue: 'Newlands, Cape Town', dateText: 'Dec 19, 2026',
        teams: ['IND-W', 'SA-W'],
        scores: { 'IND-W': '366/5 (50.0)', 'SA-W': '236 (46.0)' },
        result: 'India Women won by 130 runs',
        highlights: [
          'Another commanding batting display from IND-W posted 366/5 at Newlands.',
          'Disciplined bowling bowled SA-W out for 236 in 46 overs.',
          'Clinched the three-match ODI series with a game to spare.'
        ],
        innings: [
          {
            team: 'IND-W', score: '366/5', overs: '50.0', crr: '7.32', extras: '13',
            batters: [{ name: 'IND-W Batters', r: 353, b: 300, f: 41, s: 6, sr: '117.7', out: '5 down' }],
            bowlers: [{ name: 'SA-W Bowlers', o: '50.0', m: 0, r: 366, w: 5, econ: '7.32' }],
            fow: ['5-366 (50.0)']
          },
          {
            team: 'SA-W', score: '236', overs: '46.0', crr: '5.13', extras: '10',
            batters: [{ name: 'SA-W Batters', r: 226, b: 276, f: 24, s: 2, sr: '81.9', out: 'all out' }],
            bowlers: [{ name: 'IND-W Bowlers', o: '46.0', m: 2, r: 236, w: 10, econ: '5.13' }],
            fow: ['10-236 (46.0)']
          }
        ]
      }
    ];

    const UPCOMING_MATCHES = [
      {
        id: 'aus-nz-3test', status: 'upcoming', format: 'TEST',
        series: 'New Zealand Tour of Australia 2026', title: 'AUS vs NZ — 3rd Test (Boxing Day)',
        venue: 'Melbourne Cricket Ground, Melbourne', dateText: 'Dec 26–30, 2026', kickoffIST: '5:00 AM IST (10:30 AM local)',
        kickoffIso: '2026-12-26T05:00:00+05:30',
        teams: ['AUS', 'NZ'],
        preview: 'NZ jumped to #2 in the WTC standings after their Adelaide win. Mitchell Santner returns from a broken hand, while Steve Smith needs 69 runs to pass Ricky Ponting’s MCG Test tally.',
        pitchReport: 'Classic MCG drop-in pitch with crisp morning seam movement before flattening out on Days 2 & 3.',
        playersToWatch: ['Steve Smith (AUS)', 'Mitchell Santner (NZ)', 'Pat Cummins (AUS)', 'Kane Williamson (NZ)']
      },
      {
        id: 'sa-eng-2test', status: 'upcoming', format: 'TEST',
        series: 'England Tour of South Africa 2026', title: 'SA vs ENG — 2nd Test (Boxing Day)',
        venue: 'SuperSport Park, Centurion', dateText: 'Dec 26–30, 2026', kickoffIST: '1:30 PM IST',
        kickoffIso: '2026-12-26T13:30:00+05:30',
        teams: ['SA', 'ENG'],
        preview: 'England lead 1–0 after their 218-run Wanderers victory. South Africa look to bounce back on a lively Centurion surface.',
        pitchReport: 'High bounce and brisk carry expected throughout; pacers will dominate both new-ball spells.',
        playersToWatch: ['Ben Duckett (ENG)', 'Marques Ackerman (SA)', 'Anrich Nortje (SA)', 'Ollie Robinson (ENG)']
      },
      {
        id: 'saw-indw-1t20i', status: 'upcoming', format: 'W-T20I',
        series: 'India Women Tour of SA 2026', title: 'SA-W vs IND-W — 1st T20I',
        venue: 'Willowmoore Park, Benoni', dateText: 'Dec 26, 2026', kickoffIST: '9:30 PM IST',
        kickoffIso: '2026-12-26T21:30:00+05:30',
        teams: ['SA-W', 'IND-W'],
        preview: 'Follows India Women’s dominant 3–0 ODI clean sweep. Both sides shift focus to the shortest format in Benoni.',
        pitchReport: 'Good batting track with short square boundaries favoring aggressive strokeplay.',
        playersToWatch: ['Shafali Verma (IND-W)', 'Smriti Mandhana (IND-W)', 'Laura Wolvaardt (SA-W)', 'Anneke Bosch (SA-W)']
      },
      {
        id: 'ind-sl-3t20i', status: 'upcoming', format: 'T20I',
        series: 'Sri Lanka Tour of India 2026', title: 'IND vs SL — 3rd T20I',
        venue: 'MCA Stadium, Pune', dateText: 'Dec 27, 2026', kickoffIST: '7:00 PM IST',
        kickoffIso: '2026-12-27T19:00:00+05:30',
        teams: ['IND', 'SL'],
        preview: 'Series finale of the Sri Lanka Tour of India 2026. Expect a high-scoring contest under lights in Pune.',
        pitchReport: 'Even bounce and fast outfield; chasing teams have won 3 of the last 4 T20Is here.',
        playersToWatch: ['Abhishek Sharma (IND)', 'Kamindu Mendis (SL)', 'Axar Patel (IND)', 'Maheesh Theekshana (SL)']
      },
      {
        id: 'ind-zim-1odi', status: 'upcoming', format: 'ODI',
        series: 'Zimbabwe Tour of India 2027', title: 'IND vs ZIM — 1st ODI',
        venue: 'Eden Gardens, Kolkata', dateText: 'Jan 3, 2027', kickoffIST: '1:30 PM IST',
        kickoffIso: '2027-01-03T13:30:00+05:30',
        teams: ['IND', 'ZIM'],
        preview: 'Opening match of Zimbabwe’s 3-ODI tour of India at the iconic Eden Gardens in Kolkata.',
        pitchReport: 'True batting deck with early evening dew likely influencing the toss.',
        playersToWatch: ['Shubman Gill (IND)', 'Virat Kohli (IND)', 'Sikandar Raza (ZIM)']
      },
      {
        id: 'ind-aus-1test', status: 'upcoming', format: 'TEST',
        series: 'Border-Gavaskar Trophy 2027', title: 'IND vs AUS — 1st Test (BGT 2027)',
        venue: 'VCA Stadium, Nagpur', dateText: 'Jan 21–25, 2027', kickoffIST: '9:30 AM IST',
        kickoffIso: '2027-01-21T09:30:00+05:30',
        teams: ['IND', 'AUS'],
        preview: 'Blockbuster opener of the four-Test Border-Gavaskar Trophy 2027.',
        pitchReport: 'Classic Nagpur surface offering turn from Day 2 afternoon onwards.',
        playersToWatch: ['Jasprit Bumrah (IND)', 'Pat Cummins (AUS)', 'Ravindra Jadeja (IND)', 'Steve Smith (AUS)']
      }
    ];

    // ==================== PRE-SEEDED TOP 10 DAILY NEWS (DEC 24, 2026) ====================
    const DEFAULT_NEWS_2026_12_24 = [
      {
        rank: 1, category: 'India', readTime: '2 min', publishedAt: '10:30 AM IST',
        title: 'IND vs SL 2nd T20I at Cuttack: India Eye Series Clinch',
        summary: 'After a clinical 5-wicket win in Rajkot, Shreyas Iyer’s side look to wrap up the T20I series at Barabati Stadium tonight. Abhishek Sharma and Axar Patel carry strong form into the clash.',
        bullets: ['India lead the 3-match T20I series 1–0 after chasing 169 in 16.3 overs.', 'Vaibhav Sooryavanshi and Abhishek Sharma continue opening duties.', 'Dew factor expected under lights at Barabati Stadium, Cuttack.']
      },
      {
        rank: 2, category: 'IPL 2027', readTime: '3 min', publishedAt: '09:45 AM IST',
        title: 'IPL 2027 Auction: Pathirana Sold to MI for ₹28 Cr Record Bid',
        summary: 'Matheesha Pathirana shattered auction records at ITC Grand Goa on Dec 16, going to Mumbai Indians for ₹28 Cr (salary cap ₹18 Cr, ₹10 Cr to BCCI Player Welfare Fund). Total spend reached ₹223.25 Cr across 68 players.',
        bullets: ['Sonny Baker joined Delhi Capitals for ₹24 Cr in a fierce bidding war.', 'Under the revised IPL rule, ₹10 Cr of Pathirana’s bid goes to the BCCI Player Welfare Fund.', 'Franchises spent ₹223.25 Cr collectively across 68 signings at ITC Grand Goa.']
      },
      {
        rank: 3, category: 'IPL 2027', readTime: '2 min', publishedAt: '09:10 AM IST',
        title: 'Uncapped Star Siddharth Joon Triggers ₹19.75 Cr Bid from LSG',
        summary: 'DPL 2026 breakout sensation Siddharth Joon stunned the auction room by fetching ₹19.75 Cr from Lucknow Super Giants—an astonishing 65.8× jump over his ₹30L base price.',
        bullets: ['Highest-ever uncapped signing in the 2027 mini-auction cycle.', 'LSG beat out three franchises to lock in the young finisher.', 'Scouts highlighted his 185+ death-overs strike rate in DPL 2026.']
      },
      {
        rank: 4, category: 'IPL 2027', readTime: '2 min', publishedAt: '08:30 AM IST',
        title: 'Ben Stokes Joins KKR for ₹14 Cr; SRH Bag Yeswanth for ₹15.25 Cr',
        summary: 'Kolkata Knight Riders bolstered their middle-order firepower with Ben Stokes (₹14 Cr) and Dan Lawrence (₹9 Cr). Elsewhere, SRH signed Yeswanth for ₹15.25 Cr and RR secured pacer Nahid Rana for ₹15 Cr.',
        bullets: ['KKR now boast one of the deepest all-rounder cores in IPL 2027.', 'Nahid Rana’s express pace made him Rajasthan Royals’ marquee buy.', 'Sunrisers Hyderabad continue backing high-ceiling domestic talent.']
      },
      {
        rank: 5, category: 'India', readTime: '2 min', publishedAt: '08:00 AM IST',
        title: 'Gill (172*) and Kohli (107*) Seal India’s 2–1 ODI Series Over Sri Lanka',
        summary: 'An unbeaten 273-run partnership between Shubman Gill and Virat Kohli powered India to a 9-wicket win in Ahmedabad on Dec 19, clinching the three-match ODI series 2–1.',
        bullets: ['Gill hit 22 fours and 3 sixes in his 157-ball masterclass.', 'Kohli brought up a calm, vintage century off 111 deliveries.', 'India chased down Sri Lanka’s 311/5 with 16 balls remaining.']
      },
      {
        rank: 6, category: 'Women', readTime: '2 min', publishedAt: '07:40 AM IST',
        title: 'India Women Complete 3–0 ODI Clean Sweep Against South Africa',
        summary: 'Posting 378/5 in Bloemfontein, India Women crushed SA-W by 154 runs on Dec 22 to complete a flawless 3–0 sweep ahead of the T20I series starting Dec 26 in Benoni.',
        bullets: ['Shafali Verma impressed with a multi-wicket spell in the middle overs.', 'Richa Ghosh delivered sharp glovework throughout the tour.', 'T20I leg opens Dec 26 at Willowmoore Park (9:30 PM IST).']
      },
      {
        rank: 7, category: 'World Cricket', readTime: '3 min', publishedAt: '07:15 AM IST',
        title: 'Boxing Day Test Preview: Kiwis Leap to #2 in WTC Ahead of MCG Clash',
        summary: 'New Zealand surged to #2 in the World Test Championship table after their Adelaide triumph. Mitchell Santner returns from a broken hand, while Steve Smith sits 69 runs shy of Ricky Ponting’s MCG record.',
        bullets: ['MCG 3rd Test begins Dec 26 at 5:00 AM IST (10:30 AM local).', 'Santner’s return strengthens NZ’s spin balance and lower-order batting.', 'Smith eyes another piece of Boxing Day history in Melbourne.']
      },
      {
        rank: 8, category: 'World Cricket', readTime: '2 min', publishedAt: '06:50 AM IST',
        title: 'England Stun South Africa by 218 Runs in Wanderers 1st Test',
        summary: 'Backed by Ben Duckett (94), Emilio Gay (84), and Ollie Robinson (47*), England overpowered South Africa in Johannesburg despite Marques Ackerman’s fighting 124.',
        bullets: ['England lead the series 1–0 entering the Centurion Boxing Day Test.', 'South Africa were bowled out for 150 in their first innings.', 'Centurion pace conditions promise another electric contest.']
      },
      {
        rank: 9, category: 'Women', readTime: '2 min', publishedAt: '06:20 AM IST',
        title: 'Cricket Australia Raises WPL Window Clash with BCCI',
        summary: 'Cricket Australia has initiated calendar discussions with the BCCI regarding overlap between the Jan–Feb WPL window and lead-up schedules for the 2027 Women’s T20 World Cup & Champions Trophy.',
        bullets: ['Franchises are monitoring player availability closely for early 2027.', 'ICC scheduling committees expected to review joint proposals in January.', 'Both boards reiterated commitment to growing the women’s game.']
      },
      {
        rank: 10, category: 'India', readTime: '2 min', publishedAt: '06:00 AM IST',
        title: 'India’s Early 2027 Roadmap: Zimbabwe ODIs at Eden Gardens & BGT',
        summary: 'Following the Sri Lanka tour, India open 2027 with a 3-match ODI series against Zimbabwe starting Jan 3 at Eden Gardens, Kolkata, before hosting the 4-Test Border-Gavaskar Trophy from Jan 21 in Nagpur.',
        bullets: ['Eden Gardens hosts the Jan 3 ODI opener (1:30 PM IST).', 'Nagpur kicks off the four-Test BGT 2027 on Jan 21.', 'Selectors are balancing white-ball rotation with Test readiness.']
      }
    ];

    const ARCHIVE_NEWS_2026_12_23 = DEFAULT_NEWS_2026_12_24.map(n => ({
      ...n,
      publishedAt: 'Dec 23 Edition',
      summary: `[Archive Brief] ${n.summary}`
    }));

    // ==================== SEED REALISTIC MID-ACTION LIVE BALLS ====================
    function buildSeedLiveBalls(matchId, batTeam, bowlTeam) {
      const sq = LIVE_SQUADS[matchId];
      const b0 = sq[batTeam].batters[0];
      const b1 = sq[batTeam].batters[1];
      const bw0 = sq[bowlTeam].bowlers[0];
      const bw1 = sq[bowlTeam].bowlers[1];
      const bw2 = sq[bowlTeam].bowlers[2];

      const raw = [
        // Over 1
        { ov:0, bi:1, bat:b0, nbat:b1, bw:bw0, out:'1', br:1, er:0, et:null, leg:true, wk:false, spd:139, comm:`${bw0} hits a hard length at 139 km/h; ${b0} taps gently into the off side for a crisp single.` },
        { ov:0, bi:2, bat:b1, nbat:b0, bw:bw0, out:'0', br:0, er:0, et:null, leg:true, wk:false, spd:142, comm:`Back of a length outside off, ${b1} defends solidly with a straight bat.` },
        { ov:0, bi:3, bat:b1, nbat:b0, bw:bw0, out:'4', br:4, er:0, et:null, leg:true, wk:false, spd:138, comm:`FOUR! Width offered and ${b1} crunches it through backward point to the rope.` },
        { ov:0, bi:4, bat:b1, nbat:b0, bw:bw0, out:'0', br:0, er:0, et:null, leg:true, wk:false, spd:141, comm:`Good comeback from ${bw0}, swings back into the pads; dot ball.` },
        { ov:0, bi:5, bat:b1, nbat:b0, bw:bw0, out:'2', br:2, er:0, et:null, leg:true, wk:false, spd:137, comm:`Whipped cleanly through mid-wicket for a brisk brace.` },
        { ov:0, bi:6, bat:b1, nbat:b0, bw:bw0, out:'1', br:1, er:0, et:null, leg:true, wk:false, spd:140, comm:`Worked down to deep square leg for one. Solid opening over!` },
        // Over 2
        { ov:1, bi:1, bat:b1, nbat:b0, bw:bw1, out:'0', br:0, er:0, et:null, leg:true, wk:false, spd:92, comm:`Fired in at 92 km/h by ${bw1}; ${b1} pushes back to the bowler.` },
        { ov:1, bi:2, bat:b1, nbat:b0, bw:bw1, out:'1', br:1, er:0, et:null, leg:true, wk:false, spd:94, comm:`Nudged wide of mid-on for a quick single to rotate strike.` },
        { ov:1, bi:3, bat:b0, nbat:b1, bw:bw1, out:'6', br:6, er:0, et:null, leg:true, wk:false, spd:90, comm:`SIX! ${b0} skips down the track and launches ${bw1} high over long-on! Massive roar!` },
        { ov:1, bi:4, bat:b0, nbat:b1, bw:bw1, out:'4', br:4, er:0, et:null, leg:true, wk:false, spd:93, comm:`FOUR! Swept fine behind square, no chance for deep backward square.` },
        { ov:1, bi:5, bat:b0, nbat:b1, bw:bw1, out:'0', br:0, er:0, et:null, leg:true, wk:false, spd:95, comm:`Slightly quicker outside off, beaten on the cut.` },
        { ov:1, bi:6, bat:b0, nbat:b1, bw:bw1, out:'1', br:1, er:0, et:null, leg:true, wk:false, spd:91, comm:`Drilled down to long-off for a single. 12 off the over!` },
        // Over 3 (in progress: 2.3!)
        { ov:2, bi:1, bat:b0, nbat:b1, bw:bw2, out:'4', br:4, er:0, et:null, leg:true, wk:false, spd:136, comm:`FOUR! ${b0} greets ${bw2} with a scorching cover drive past mid-off.` },
        { ov:2, bi:2, bat:b0, nbat:b1, bw:bw2, out:'Wd', br:0, er:1, et:'Wd', leg:false, wk:false, spd:135, comm:`Wide signaled down leg side by the umpire, +1 extra run.` },
        { ov:2, bi:2, bat:b0, nbat:b1, bw:bw2, out:'2', br:2, er:0, et:null, leg:true, wk:false, spd:137, comm:`Tucked behind square on the leg side for an easy two.` },
        { ov:2, bi:3, bat:b0, nbat:b1, bw:bw2, out:'1', br:1, er:0, et:null, leg:true, wk:false, spd:138, comm:`Punched off the back foot to deep point for one. Live at 2.3 overs!` }
      ];

      let seq = 0;
      const now = Date.now();
      return raw.map((d, i) => {
        seq++;
        const nextStr = d.leg && d.br % 2 === 1 ? d.nbat : d.bat;
        const nextNStr = d.leg && d.br % 2 === 1 ? d.bat : d.nbat;
        const endOverSwap = d.leg && d.bi === 6;
        return {
          type: 'ball',
          seq,
          matchId,
          innings: 1,
          overNumber: d.ov,
          ballInOver: d.bi,
          overLabel: d.leg ? `${d.ov}.${d.bi}` : `${d.ov}.${d.bi - 1} (${d.et})`,
          batter: d.bat,
          bowler: d.bw,
          outcome: d.out,
          batRuns: d.br,
          extraRuns: d.er,
          extraType: d.et,
          totalRuns: d.br + d.er,
          isLegal: d.leg,
          isWicket: d.wk,
          speedKmh: d.spd,
          nextStriker: endOverSwap ? nextNStr : nextStr,
          nextNonStriker: endOverSwap ? nextStr : nextNStr,
          nextBatterIdx: 2,
          commentary: d.comm,
          ts: now - (raw.length - i) * 6500
        };
      });
    }

    function createInitialState() {
      const demoBalls = buildSeedLiveBalls('demo', 'IND', 'SL');
      const vhtBalls = buildSeedLiveBalls('vht-man-skm', 'MAN', 'SKM').slice(0, 10);
      return {
        users: [
          { id: 'u_fan', email: 'fan@krikbuzz.live', password: hashSimple('fan123'), name: 'Demo Fan', role: 'fan', points: 23, exactHits: 2, closeHits: 1, streak: 2 },
          { id: 'u_admin', email: 'admin@krikbuzz.live', password: hashSimple('admin123'), name: 'Broadcast Admin', role: 'admin', points: 0, exactHits: 0, closeHits: 0, streak: 0 },
          { id: 'u_r1', email: 'aarav@krikbuzz.live', password: 'r', name: 'Aarav_CSK', role: 'fan', points: 36, exactHits: 3, closeHits: 2, streak: 3 },
          { id: 'u_r2', email: 'priya@krikbuzz.live', password: 'r', name: 'Priya_RCB', role: 'fan', points: 29, exactHits: 2, closeHits: 3, streak: 1 },
          { id: 'u_r3', email: 'rohan@krikbuzz.live', password: 'r', name: 'Rohan_MI', role: 'fan', points: 20, exactHits: 2, closeHits: 0, streak: 0 },
          { id: 'u_r4', email: 'ananya@krikbuzz.live', password: 'r', name: 'Ananya_SRH', role: 'fan', points: 13, exactHits: 1, closeHits: 1, streak: 1 }
        ],
        liveMatches: {
          demo: {
            id: 'demo', status: 'live', format: 'T20I',
            series: 'Sri Lanka Tour of India 2026', title: 'IND vs SL — 2nd T20I',
            venue: 'Barabati Stadium, Cuttack', dateText: 'Dec 24, 2026 · 7:00 PM IST (LIVE SIM)',
            teams: ['IND', 'SL'], maxOvers: 20, innings: 1,
            battingTeam: 'IND', bowlingTeam: 'SL', target: null,
            lastSeq: demoBalls[demoBalls.length - 1].seq,
            balls: demoBalls,
            syncedOverLimit: 2, // Over-by-over scorecard synced through 2.0 initially!
            inningsSummaries: [],
            freeHit: false
          },
          'vht-man-skm': {
            id: 'vht-man-skm', status: 'live', format: 'DOMESTIC',
            series: 'Vijay Hazare Trophy Plate 2026', title: 'MAN vs SKM — Plate Group',
            venue: 'Sardar Patel Stadium, Ahmedabad', dateText: 'Dec 24, 2026 · LIVE SIM',
            teams: ['MAN', 'SKM'], maxOvers: 50, innings: 1,
            battingTeam: 'MAN', bowlingTeam: 'SKM', target: null,
            lastSeq: vhtBalls[vhtBalls.length - 1].seq,
            balls: vhtBalls,
            syncedOverLimit: 1,
            inningsSummaries: [],
            freeHit: false
          }
        },
        predictions: [],
        chats: {
          demo: [
            { id: 'c1', userId: 'u_r1', userName: 'Aarav_CSK', text: 'Abhishek Sharma timing it like a dream at Cuttack!', ts: Date.now() - 45000 },
            { id: 'c2', userId: 'u_r2', userName: 'Priya_RCB', text: 'IND eyeing a massive powerplay total tonight 🔥', ts: Date.now() - 22000 }
          ],
          'vht-man-skm': [
            { id: 'cv1', userId: 'u_r3', userName: 'Rohan_MI', text: 'Great start by Manipur in the Vijay Hazare Plate!', ts: Date.now() - 30000 }
          ]
        },
        sim: { running: true, pace: 'realistic' }
      };
    }

    function loadDB() {
      try {
        const raw = safeStorage.get(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.liveMatches && parsed.liveMatches.demo) return parsed;
        }
      } catch {}
      const init = createInitialState();
      saveDB(init);
      return init;
    }

    function saveDB(st) {
      try { safeStorage.set(STORAGE_KEY, JSON.stringify(st)); } catch {}
    }

    let DB = loadDB();
    let currentToken = safeStorage.get(AUTH_KEY) || null;
    let currentUser = currentToken ? DB.users.find(u => u.id === currentToken.split('.')[0]) || null : null;

    // UI State
    let currentView = 'home'; // home | match | apilab
    let activeMatchId = 'demo';
    let matchFilter = 'all';
    let newsCategory = 'All';
    let newsDate = TODAY_DATE;
    let activeMcTab = 'feed';
    let scorecardInnIdx = 0;

    // Disconnect / Replay per active live match
    let isConnected = true;
    let offlineSavedSeq = 0;
    let clientRenderedBalls = {};
    let replayedSeqs = new Set();

    // Sync clientRenderedBalls
    function syncRenderedForMatch(mid) {
      const m = DB.liveMatches[mid];
      if (!m) return;
      if (!clientRenderedBalls[mid]) clientRenderedBalls[mid] = [...m.balls];
    }
    syncRenderedForMatch('demo');
    syncRenderedForMatch('vht-man-skm');

    // Sim countdown
    let simTimeout = null;
    let nextBallEpoch = Date.now() + 6200;
    let chatTimestamps = [];
    let pushEnabled = false;
    let authMode = 'login';
    let reminders = (() => {
      try { return JSON.parse(safeStorage.get(REMIND_KEY) || '{}'); }
      catch { return {}; }
    })();

    // ==================== AI KEY CONFIG & DIRECT PROVIDER CALL ====================
    function getAiConfig() {
      try { return JSON.parse(safeStorage.get(AI_CFG_KEY) || 'null'); } catch { return null; }
    }

    async function callUserAI({ prompt, system = '', jsonMode = false, useSearchGrounding = false, timeoutMs = 15000 }) {
      const cfg = getAiConfig();
      if (!cfg || !cfg.key) return { ok: false, error: 'No API key configured.' };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        if (cfg.provider === 'gemini') {
          const model = cfg.model || 'gemini-2.5-flash';
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.key)}`;
          const payload = { contents: [{ parts: [{ text: prompt }] }] };
          if (system) payload.systemInstruction = { parts: [{ text: system }] };
          if (useSearchGrounding && cfg.grounding !== false) payload.tools = [{ google_search: {} }];
          if (jsonMode && !useSearchGrounding) payload.generationConfig = { responseMimeType: 'application/json' };
          const res = await fetch(url, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload), signal: controller.signal
          });
          clearTimeout(timer);
          if (!res.ok) return { ok: false, error: `Gemini HTTP ${res.status}` };
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          return text ? { ok: true, text } : { ok: false, error: 'Empty response from Gemini' };
        } else {
          // OpenAI-compatible (Groq / OpenRouter)
          const endpoint = cfg.provider === 'groq'
            ? 'https://api.groq.com/openai/v1/chat/completions'
            : 'https://openrouter.ai/api/v1/chat/completions';
          const messages = [];
          if (system) messages.push({ role: 'system', content: system });
          messages.push({ role: 'user', content: prompt });
          const body = { model: cfg.model, messages };
          if (jsonMode) body.response_format = { type: 'json_object' };
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.key}` },
            body: JSON.stringify(body), signal: controller.signal
          });
          clearTimeout(timer);
          if (!res.ok) return { ok: false, error: `${cfg.provider} HTTP ${res.status}` };
          const data = await res.json();
          const text = data?.choices?.[0]?.message?.content || '';
          return text ? { ok: true, text } : { ok: false, error: 'Empty response from provider' };
        }
      } catch (err) {
        clearTimeout(timer);
        return { ok: false, error: err?.name === 'AbortError' ? 'Request timed out' : (err?.message || 'Network/CORS error') };
      }
    }

    function updateAiHeaderUI() {
      const cfg = getAiConfig();
      const dot = document.getElementById('aiKeyHeaderDot');
      const txt = document.getElementById('aiKeyHeaderText');
      const pill = document.getElementById('askEnginePill');
      if (cfg && cfg.key) {
        dot.className = 'w-2 h-2 rounded-full bg-emeraldLive live-dot';
        txt.textContent = 'AI Live';
        if (pill) pill.textContent = `Powered by ${cfg.provider.toUpperCase()} • Grounded`;
      } else {
        dot.className = 'w-2 h-2 rounded-full bg-slate-500';
        txt.textContent = 'Add API Key';
        if (pill) pill.textContent = 'Grounded Engine';
      }
      renderAiFeatureMatrix();
    }

    function renderAiFeatureMatrix() {
      const el = document.getElementById('aiFeatureMatrix');
      if (!el) return;
      const cfg = getAiConfig();
      const active = !!(cfg && cfg.key);
      const badge = active
        ? `<span class="text-emeraldLive font-bold">Live AI Key</span>`
        : `<span class="text-slate-400">Built-in Engine</span>`;
      el.innerHTML = ['Top 10 Daily News', 'Live Commentary', 'Ask the Match', 'Chat Moderation', 'Innings Summary'].map(f => `
        <div class="px-2.5 py-1.5 rounded-lg bg-obsidian border border-slateline flex items-center justify-between gap-1">
          <span class="text-slate-300 truncate">${f}</span>${badge}
        </div>`).join('');
    }

    // ==================== MATCH AGGREGATION ENGINE ====================
    function computeStats(balls, matchObj, inningsNum, maxOverLimit = null) {
      let innBalls = balls.filter(b => b.innings === inningsNum);
      if (maxOverLimit !== null) {
        innBalls = innBalls.filter(b => b.overNumber < maxOverLimit);
      }
      const batTeam = inningsNum === 1 ? matchObj.teams[0] : matchObj.teams[1];
      const bowlTeam = inningsNum === 1 ? matchObj.teams[1] : matchObj.teams[0];
      const sq = LIVE_SQUADS[matchObj.id];

      let runs = 0, wickets = 0, legalBalls = 0, fours = 0, sixes = 0;
      const extras = { wd: 0, nb: 0, total: 0 };
      const battersMap = {};
      const bowlersMap = {};
      const fow = [];

      const ensureBat = (n) => {
        if (!battersMap[n]) battersMap[n] = { name: n, r: 0, b: 0, f: 0, s: 0, out: 'not out' };
        return battersMap[n];
      };
      const ensureBowl = (n) => {
        if (!bowlersMap[n]) bowlersMap[n] = { name: n, legalBalls: 0, r: 0, w: 0 };
        return bowlersMap[n];
      };
      if (sq && sq[batTeam]) {
        ensureBat(sq[batTeam].batters[0]);
        ensureBat(sq[batTeam].batters[1]);
      }

      for (const b of innBalls) {
        const bt = ensureBat(b.batter);
        const bw = ensureBowl(b.bowler);
        runs += b.totalRuns;
        bw.r += b.totalRuns;
        if (b.isLegal) {
          legalBalls++;
          bw.legalBalls++;
          bt.b++;
          bt.r += b.batRuns;
          if (b.batRuns === 4) { bt.f++; fours++; }
          if (b.batRuns === 6) { bt.s++; sixes++; }
        } else {
          extras.total += b.extraRuns;
          if (b.extraType === 'Wd') extras.wd += b.extraRuns;
          if (b.extraType === 'Nb') extras.nb += b.extraRuns;
        }
        if (b.isWicket) {
          wickets++;
          bw.w++;
          bt.out = b.dismissalText || `b ${b.bowler}`;
          fow.push(`${wickets}-${runs} (${b.batter}, ${b.overLabel})`);
        }
      }

      const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
      const crr = legalBalls > 0 ? (runs / (legalBalls / 6)).toFixed(2) : '0.00';
      const lastBall = innBalls[innBalls.length - 1];
      const strName = lastBall ? lastBall.nextStriker : (sq ? sq[batTeam].batters[0] : 'Batter 1');
      const nstrName = lastBall ? lastBall.nextNonStriker : (sq ? sq[batTeam].batters[1] : 'Batter 2');
      const currentOverIdx = Math.floor(legalBalls / 6);
      const bwName = sq ? sq[bowlTeam].bowlers[currentOverIdx % sq[bowlTeam].bowlers.length] : 'Bowler';

      const batters = Object.values(battersMap).map(x => ({
        ...x, sr: x.b > 0 ? ((x.r / x.b) * 100).toFixed(1) : '0.0'
      }));
      const bowlers = Object.values(bowlersMap).map(x => ({
        ...x,
        o: `${Math.floor(x.legalBalls / 6)}.${x.legalBalls % 6}`,
        m: 0,
        econ: x.legalBalls > 0 ? (x.r / (x.legalBalls / 6)).toFixed(2) : '0.00'
      }));

      return {
        batTeam, bowlTeam, runs, wickets, legalBalls, overs, crr, extras, fours, sixes,
        batters, bowlers, fow, currentOverIdx,
        striker: ensureBat(strName),
        nonStriker: ensureBat(nstrName),
        bowler: ensureBowl(bwName),
        lastSix: innBalls.slice(-6)
      };
    }

    // ==================== BALL SIMULATOR (5–8 SECONDS) ====================
    function simulateDelivery(matchId, forceOutcome = 'random') {
      const m = DB.liveMatches[matchId];
      if (!m) return null;
      const sq = LIVE_SQUADS[matchId];
      const stats = computeStats(m.balls, m, m.innings);
      const batOrder = sq[m.battingTeam].batters;
      const bowlOrder = sq[m.bowlingTeam].bowlers;
      const overNum = Math.floor(stats.legalBalls / 6);
      const ballInOver = (stats.legalBalls % 6) + 1;
      const bowler = bowlOrder[overNum % bowlOrder.length];
      const innBalls = m.balls.filter(b => b.innings === m.innings);
      const prev = innBalls[innBalls.length - 1];

      let striker = prev ? prev.nextStriker : batOrder[0];
      let nonStriker = prev ? prev.nextNonStriker : batOrder[1];
      let nextIdx = prev ? prev.nextBatterIdx : 2;

      let out = forceOutcome;
      if (out === 'random') {
        const r = Math.random();
        if (r < 0.25) out = '0';
        else if (r < 0.56) out = '1';
        else if (r < 0.68) out = '2';
        else if (r < 0.70) out = '3';
        else if (r < 0.83) out = '4';
        else if (r < 0.89) out = '6';
        else if (r < 0.94 && !m.freeHit) out = 'W';
        else if (r < 0.975) out = 'Wd';
        else out = 'Nb';
      }

      let isLegal = true, isWicket = false, batRuns = 0, extraRuns = 0, extraType = null, dismissalText = '';
      if (out === 'Wd') { isLegal = false; extraType = 'Wd'; extraRuns = 1; }
      else if (out === 'Nb') { isLegal = false; extraType = 'Nb'; extraRuns = 1; m.freeHit = true; }
      else if (out === 'W') {
        isWicket = true;
        m.freeHit = false;
        const kinds = [`c ${bowlOrder[(overNum + 1) % bowlOrder.length]} b ${bowler}`, `b ${bowler}`, `lbw b ${bowler}`, `run out`];
        dismissalText = kinds[Math.floor(Math.random() * kinds.length)];
      } else {
        batRuns = parseInt(out, 10) || 0;
        m.freeHit = false;
      }

      let nextStriker = striker, nextNonStriker = nonStriker;
      if (isWicket) {
        nextStriker = nextIdx < batOrder.length ? batOrder[nextIdx++] : batOrder[0];
      } else if (isLegal && batRuns % 2 === 1) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }
      const isOverComplete = isLegal && ballInOver === 6;
      if (isOverComplete) [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];

      const speedKmh = /Arshdeep|Prince|Thushara|Malinga|Bishworjit|Gurung/i.test(bowler)
        ? 133 + Math.floor(Math.random() * 14)
        : 86 + Math.floor(Math.random() * 14);

      const newSeq = m.lastSeq + 1;
      m.lastSeq = newSeq;
      const overLabel = isLegal ? `${overNum}.${ballInOver}` : `${overNum}.${stats.legalBalls % 6} (${extraType})`;
      const baseCommentary = buildBroadcastCommentary({ striker, bowler, outcome: out, batRuns, extraType, speedKmh, dismissalText, freeHit: m.freeHit });

      const ball = {
        type: 'ball', seq: newSeq, matchId, innings: m.innings,
        overNumber: overNum, ballInOver, overLabel,
        batter: striker, bowler, outcome: out,
        batRuns, extraRuns, extraType, totalRuns: batRuns + extraRuns,
        isLegal, isWicket, dismissalText, speedKmh,
        nextStriker, nextNonStriker, nextBatterIdx: nextIdx,
        commentary: baseCommentary,
        ts: Date.now()
      };

      m.balls.push(ball);
      if (m.balls.length > 350) m.balls = m.balls.slice(-350);

      // Over-by-over scorecard sync updates ONLY on over completion!
      if (isOverComplete) {
        m.syncedOverLimit = overNum + 1;
        scorePredictionsForOver(matchId, m.innings, overNum);
      }

      saveDB(DB);
      broadcast({ type: 'ball', ball });
      handleIncomingBall(ball);

      // Check innings end (loop smoothly)
      const post = computeStats(m.balls, m, m.innings);
      if (post.wickets >= 10 || post.legalBalls >= m.maxOvers * 6 || (m.innings === 2 && m.target && post.runs >= m.target)) {
        concludeInnings(m, post);
      }

      return ball;
    }

    function buildBroadcastCommentary({ striker, bowler, outcome, speedKmh, dismissalText, freeHit }) {
      const lengths = ['good length', 'back of a length', 'full outside off', 'short of a length', 'yorker length'];
      const len = lengths[Math.floor(Math.random() * lengths.length)];
      if (outcome === 'W') return `WICKET! ${bowler} (${speedKmh} km/h, ${len}) removes ${striker} — ${dismissalText}! Huge roar from the stadium!`;
      if (outcome === '6') return `SIX! ${striker} gets under the ${len} delivery at ${speedKmh} km/h and launches ${bowler} high over the ropes!`;
      if (outcome === '4') return `FOUR! Cracking shot by ${striker} off ${bowler} (${speedKmh} km/h), racing away to the boundary fence.`;
      if (outcome === 'Wd') return `Wide! ${bowler} strays down the leg side at ${speedKmh} km/h; extra run added.`;
      if (outcome === 'Nb') return `No-ball! ${bowler} oversteps at ${speedKmh} km/h — Free Hit coming up!`;
      if (outcome === '0') return `Dot ball. ${len} from ${bowler} at ${speedKmh} km/h; ${striker} defends watchfully.`;
      if (outcome === '1') return `${striker} works the ${len} ball from ${bowler} (${speedKmh} km/h) into the gap for a single.`;
      if (outcome === '2') return `Driven cleanly by ${striker} off ${bowler} (${speedKmh} km/h); they race back for two.`;
      return `Placed into the deep off ${bowler} for three brisk runs!${freeHit ? ' (Free Hit)' : ''}`;
    }

    function concludeInnings(m, stats) {
      m.inningsSummaries.unshift({
        innings: m.innings, team: stats.batTeam, score: `${stats.runs}/${stats.wickets} (${stats.overs})`,
        highlights: [
          `${stats.batTeam} posted ${stats.runs}/${stats.wickets} in ${stats.overs} overs (CRR ${stats.crr}).`,
          `Hit ${stats.fours} fours and ${stats.sixes} sixes (Extras: ${stats.extras.total}).`,
          stats.batters.length ? `Top scorer: ${[...stats.batters].sort((a,b)=>b.r-a.r)[0].name} (${[...stats.batters].sort((a,b)=>b.r-a.r)[0].r}).` : 'Solid innings.'
        ]
      });
      if (m.innings === 1) {
        m.innings = 2;
        m.target = stats.runs + 1;
        m.battingTeam = m.teams[1];
        m.bowlingTeam = m.teams[0];
        m.syncedOverLimit = 0;
        showAlertBanner('INNINGS BREAK', `Target for ${m.battingTeam}: ${m.target}`, 'gold');
      } else {
        m.innings = 1;
        m.target = null;
        m.battingTeam = m.teams[0];
        m.bowlingTeam = m.teams[1];
        m.balls = buildSeedLiveBalls(m.id, m.teams[0], m.teams[1]);
        m.lastSeq = m.balls[m.balls.length - 1].seq;
        m.syncedOverLimit = 2;
        clientRenderedBalls[m.id] = [...m.balls];
        showAlertBanner('MATCH LOOPED', `Starting fresh live edition of ${m.title}`, 'cyan');
      }
      saveDB(DB);
      renderAll();
    }

    function scorePredictionsForOver(matchId, innings, completedOverIdx) {
      const m = DB.liveMatches[matchId];
      const ovBalls = m.balls.filter(b => b.innings === innings && b.overNumber === completedOverIdx);
      const actualRuns = ovBalls.reduce((s, b) => s + b.totalRuns, 0);
      const actualBucket = actualRuns <= 5 ? '0-5' : (actualRuns <= 10 ? '6-10' : '11+');
      const order = ['0-5', '6-10', '11+'];

      DB.predictions.forEach(p => {
        if (p.matchId === matchId && p.innings === innings && p.over === completedOverIdx && p.status === 'pending') {
          const diff = Math.abs(order.indexOf(p.bucket) - order.indexOf(actualBucket));
          const pts = diff === 0 ? 10 : (diff === 1 ? 3 : 0);
          p.status = 'scored'; p.actualRuns = actualRuns; p.points = pts;
          const u = DB.users.find(x => x.id === p.userId);
          if (u) {
            u.points += pts;
            if (pts === 10) { u.exactHits = (u.exactHits || 0) + 1; u.streak = (u.streak || 0) + 1; }
            else if (pts === 3) { u.closeHits = (u.closeHits || 0) + 1; }
            else { u.streak = 0; }
          }
          if (currentUser && p.userId === currentUser.id) {
            showToast(`Over ${completedOverIdx + 1} finished (${actualRuns} runs): +${pts} pts!`, pts > 0 ? 'gold' : 'slate');
          }
        }
      });
      saveDB(DB);
    }

    function scheduleNextSimTick() {
      clearTimeout(simTimeout);
      if (!DB.sim.running) return;
      const delay = DB.sim.pace === 'fast' ? 2000 : (5000 + Math.floor(Math.random() * 3001));
      nextBallEpoch = Date.now() + delay;
      simTimeout = setTimeout(() => {
        simulateDelivery('demo', 'random');
        if (Math.random() < 0.75) simulateDelivery('vht-man-skm', 'random');
        scheduleNextSimTick();
      }, delay);
    }

    function updateCountdownUI() {
      const el = document.getElementById('mcCountdownText');
      if (!el) return;
      if (!DB.sim.running) { el.textContent = 'Sim paused'; return; }
      const sec = Math.max(0, Math.ceil((nextBallEpoch - Date.now()) / 1000));
      el.textContent = `Next ball in ~${sec}s`;
    }

    // ==================== BROADCASTCHANNEL ====================
    function broadcast(msg) { if (bc) bc.postMessage(msg); }
    if (bc) {
      bc.onmessage = (e) => {
        DB = loadDB();
        if (e.data?.type === 'ball') handleIncomingBall(e.data.ball);
        else renderAll();
      };
    }

    function handleIncomingBall(ball) {
      syncRenderedForMatch(ball.matchId);
      if (ball.matchId === activeMatchId && !isConnected) {
        updateOfflineBanner();
        return;
      }
      if (!clientRenderedBalls[ball.matchId].some(b => b.seq === ball.seq)) {
        clientRenderedBalls[ball.matchId].push(ball);
      }
      if (ball.matchId === activeMatchId && currentView === 'match') {
        renderMatchCentre();
        flashScoreHero(ball.outcome);
        if (ball.isWicket) {
          showAlertBanner('WICKET!', `${ball.batter} out (${ball.overLabel})`, 'crimson');
          fireWicketPush(ball);
        }
      }
      if (currentView === 'home') renderMatchesGrid();
      updateHeaderLivePill();
    }

    function flashScoreHero(outcome) {
      const hero = document.getElementById('mcScoreboardHero');
      if (!hero) return;
      hero.classList.remove('flash-green', 'flash-gold', 'flash-red');
      void hero.offsetWidth;
      if (outcome === 'W') hero.classList.add('flash-red');
      else if (outcome === '4' || outcome === '6') hero.classList.add('flash-gold');
      else hero.classList.add('flash-green');
    }

    // ==================== DISCONNECT / RECONNECT REPLAY ====================
    async function toggleConnection() {
      const m = DB.liveMatches[activeMatchId];
      if (!m) return;
      if (isConnected) {
        isConnected = false;
        offlineSavedSeq = clientRenderedBalls[activeMatchId].length
          ? clientRenderedBalls[activeMatchId][clientRenderedBalls[activeMatchId].length - 1].seq : 0;
        document.getElementById('mcOfflineBanner').classList.remove('hidden');
        document.getElementById('mcOfflineSeq').textContent = `seq #${offlineSavedSeq}`;
        updateOfflineBanner();
        showToast(`Disconnected at seq #${offlineSavedSeq}`, 'crimson');
      } else {
        const res = await apiClient.request('GET', `/api/matches/${activeMatchId}/balls?since=${offlineSavedSeq}`);
        const missed = res.data.balls || [];
        isConnected = true;
        document.getElementById('mcOfflineBanner').classList.add('hidden');
        missed.forEach(b => {
          if (!clientRenderedBalls[activeMatchId].some(x => x.seq === b.seq)) {
            clientRenderedBalls[activeMatchId].push(b);
            replayedSeqs.add(b.seq);
          }
        });
        clientRenderedBalls[activeMatchId].sort((a, b) => a.seq - b.seq);
        showToast(missed.length ? `Replayed ${missed.length} missed ball(s) in order!` : 'Reconnected — no missed balls', 'emerald');
        renderMatchCentre();
      }
      renderDisconnectBtn();
    }

    function updateOfflineBanner() {
      const m = DB.liveMatches[activeMatchId];
      if (!m) return;
      const missed = m.balls.filter(b => b.seq > offlineSavedSeq).length;
      document.getElementById('mcOfflineMissed').textContent = `${missed} ball${missed === 1 ? '' : 's'} missed while offline`;
    }

    function renderDisconnectBtn() {
      const btn = document.getElementById('mcDisconnectBtn');
      const m = DB.liveMatches[activeMatchId];
      if (!btn || !m) { if (btn) btn.classList.add('hidden'); return; }
      btn.classList.remove('hidden');
      const lastSeq = (clientRenderedBalls[activeMatchId] || []).slice(-1)[0]?.seq || 0;
      btn.textContent = isConnected ? `Simulate Disconnect (seq #${lastSeq})` : `Reconnect & Replay (from #${offlineSavedSeq})`;
      btn.className = isConnected
        ? 'w-full px-3 py-1.5 rounded-lg text-[11px] font-bold border border-slateline bg-obsidian hover:bg-surfaceElevated text-slate-200 transition tabular-nums'
        : 'w-full px-3 py-1.5 rounded-lg text-[11px] font-bold border border-emeraldLive/50 bg-emeraldLive/20 text-emeraldLive transition tabular-nums';
    }

    // ==================== API CLIENT (CONTRACT ROUTER) ====================
    const PROFANITY = ['idiot', 'stupid', 'trash', 'loser', 'hate', 'scam', 'fraud', 'bastard', 'damn', 'kill', 'shut up', 'moron', 'dumb'];

    const apiClient = {
      async request(method, path, body = null) {
        const t0 = performance.now();
        await new Promise(r => setTimeout(r, 12));
        const url = new URL(path, 'http://krikbuzz.local');
        const p = url.pathname;
        const wrap = (status, data) => ({ status, data, latencyMs: Math.max(1, Math.round(performance.now() - t0)) });

        if (method === 'GET' && p === '/api/health') return wrap(200, { status: 'ok', time: new Date().toISOString() });

        if (method === 'POST' && p === '/api/auth/signup') {
          const { email, password, name } = body || {};
          if (!email || !password || !name) return wrap(400, { error: 'Missing required fields' });
          if (DB.users.some(u => u.email.toLowerCase() === email.toLowerCase())) return wrap(409, { error: 'Email already exists' });
          const u = { id: 'u_' + Date.now(), email, password: hashSimple(password), name, role: 'fan', points: 0, exactHits: 0, closeHits: 0, streak: 0 };
          DB.users.push(u); saveDB(DB);
          return wrap(201, { token: `${u.id}.${Math.random().toString(36).slice(2)}`, user: { id: u.id, email: u.email, name: u.name, role: u.role, points: u.points } });
        }

        if (method === 'POST' && p === '/api/auth/login') {
          const { email, password } = body || {};
          const u = DB.users.find(x => x.email.toLowerCase() === (email || '').toLowerCase() && x.password === hashSimple(password || ''));
          if (!u) return wrap(401, { error: 'Invalid credentials' });
          return wrap(200, { token: `${u.id}.${Math.random().toString(36).slice(2)}`, user: { id: u.id, email: u.email, name: u.name, role: u.role, points: u.points } });
        }

        if (method === 'GET' && p === '/api/matches') {
          const live = Object.values(DB.liveMatches).map(m => {
            const st = computeStats(m.balls, m, m.innings);
            return { id: m.id, status: 'live', title: m.title, format: m.format, score: `${st.runs}/${st.wickets} (${st.overs})`, lastSeq: m.lastSeq };
          });
          return wrap(200, { matches: [...live, ...PAST_MATCHES.map(x => ({ id: x.id, status: 'past', title: x.title, result: x.result })), ...UPCOMING_MATCHES.map(x => ({ id: x.id, status: 'upcoming', title: x.title, kickoffIST: x.kickoffIST }))] });
        }

        const ballsMatch = p.match(/^\/api\/matches\/([^/]+)\/balls$/);
        if (method === 'GET' && ballsMatch) {
          const mid = ballsMatch[1];
          const m = DB.liveMatches[mid];
          if (!m) return wrap(404, { error: 'Live match stream not found' });
          const since = parseInt(url.searchParams.get('since') || '0', 10);
          const balls = m.balls.filter(b => b.seq > since).sort((a, b) => a.seq - b.seq);
          return wrap(200, { matchId: mid, since, balls });
        }

        if (method === 'GET' && /^\/api\/matches\/[^/]+\/leaderboard$/.test(p)) {
          const lb = [...DB.users].filter(u => u.role === 'fan').sort((a, b) => b.points - a.points)
            .map((u, i) => ({ rank: i + 1, name: u.name, points: u.points, exactHits: u.exactHits || 0, closeHits: u.closeHits || 0, streak: u.streak || 0 }));
          return wrap(200, { leaderboard: lb });
        }

        const predMatch = p.match(/^\/api\/matches\/([^/]+)\/predictions$/);
        if (method === 'POST' && predMatch) {
          if (!currentUser) return wrap(401, { error: 'Sign in required' });
          const mid = predMatch[1];
          const m = DB.liveMatches[mid];
          if (!m) return wrap(404, { error: 'Predictions only available for live matches' });
          const { innings, over, bucket } = body || {};
          if (!['0-5', '6-10', '11+'].includes(bucket)) return wrap(400, { error: 'Invalid bucket (0-5, 6-10, 11+)' });
          const st = computeStats(m.balls, m, m.innings);
          if (innings !== m.innings || over <= st.currentOverIdx) return wrap(409, { error: `Over ${over + 1} is already locked` });
          if (DB.predictions.some(x => x.matchId === mid && x.userId === currentUser.id && x.innings === innings && x.over === over)) {
            return wrap(409, { error: 'Already predicted for this over' });
          }
          const pr = { id: 'p_' + Date.now(), matchId: mid, userId: currentUser.id, innings, over, bucket, status: 'pending', actualRuns: null, points: 0 };
          DB.predictions.unshift(pr); saveDB(DB);
          return wrap(201, { prediction: pr });
        }

        const chatMatch = p.match(/^\/api\/matches\/([^/]+)\/chat$/);
        if (method === 'POST' && chatMatch) {
          const text = (body?.text || '').trim();
          if (!text) return wrap(400, { error: 'Message required' });
          const now = Date.now();
          chatTimestamps = chatTimestamps.filter(t => now - t < 10000);
          if (chatTimestamps.length >= 5) return wrap(429, { error: 'Rate limit exceeded (5 msgs / 10s). Please wait.' });
          if (PROFANITY.some(w => text.toLowerCase().includes(w))) {
            return wrap(422, { error: 'Blocked by AI moderation: abusive language detected.' });
          }
          chatTimestamps.push(now);
          const mid = chatMatch[1];
          if (!DB.chats[mid]) DB.chats[mid] = [];
          const msg = { id: 'c_' + now, userId: currentUser?.id || 'guest', userName: currentUser?.name || 'Guest Fan', text, ts: now };
          DB.chats[mid].push(msg); saveDB(DB);
          broadcast({ type: 'chat' });
          return wrap(201, { message: msg });
        }

        const askMatch = p.match(/^\/api\/matches\/([^/]+)\/ask$/);
        if (method === 'POST' && askMatch) {
          const q = (body?.question || '').trim();
          if (!q) return wrap(400, { error: 'Question required' });
          const ans = await answerMatchQuestion(askMatch[1], q);
          return wrap(200, { answer: ans });
        }

        const simMatch = p.match(/^\/api\/matches\/([^/]+)\/simulate$/);
        if (method === 'POST' && simMatch) {
          if (!currentUser || currentUser.role !== 'admin') return wrap(403, { error: 'Forbidden: admin role required' });
          const ball = simulateDelivery(simMatch[1], body?.forceOutcome || 'random');
          return ball ? wrap(200, { ball }) : wrap(404, { error: 'Live match not found' });
        }

        if (method === 'GET' && p === '/api/news') {
          const d = url.searchParams.get('date') || TODAY_DATE;
          return wrap(200, { date: d, items: getNewsForDate(d) });
        }

        return wrap(404, { error: 'Route not found' });
      }
    };

    // ==================== GROUNDED ASK THE MATCH ====================
    async function answerMatchQuestion(matchId, question) {
      const q = question.toLowerCase();
      if (/weather|rain|temperature|london|stock|election|movie|president/.test(q)) {
        return `I can only answer using recorded match data. That detail is not available in the stored match log.`;
      }
      const liveM = DB.liveMatches[matchId];
      const pastM = PAST_MATCHES.find(x => x.id === matchId);

      let context = {};
      if (liveM) {
        const st = computeStats(liveM.balls, liveM, liveM.innings);
        context = {
          title: liveM.title, status: 'LIVE', score: `${st.runs}/${st.wickets} (${st.overs})`, runRate: st.crr,
          topBatters: [...st.batters].sort((a,b)=>b.r-a.r).slice(0, 3),
          topBowlers: [...st.bowlers].sort((a,b)=>b.w-a.w).slice(0, 3)
        };
      } else if (pastM) {
        context = {
          title: pastM.title, status: 'COMPLETED', result: pastM.result, scores: pastM.scores,
          highlights: pastM.highlights, innings: pastM.innings.map(i => ({ team: i.team, score: i.score, batters: i.batters.slice(0,4), bowlers: i.bowlers.slice(0,3) }))
        };
      }

      const aiRes = await callUserAI({
        system: 'You are Krikbuzz Live grounded stats assistant. Answer ONLY using the provided JSON match data. If the data cannot answer it, reply: "I can only answer using recorded match data. That detail is not available in the stored match log."',
        prompt: `Match JSON: ${JSON.stringify(context)}\n\nQuestion: ${question}`,
        timeoutMs: 8000
      });
      if (aiRes.ok) return aiRes.text;

      // Grounded local fallback
      if (liveM) {
        const st = computeStats(liveM.balls, liveM, liveM.innings);
        if (/top scorer|most runs|highest/.test(q)) {
          const t = [...st.batters].sort((a,b)=>b.r-a.r)[0];
          return t ? `${t.name} is the top scorer with ${t.r} (${t.b}) at SR ${t.sr}.` : 'No runs scored yet.';
        }
        if (/bowl|wicket/.test(q)) {
          const bw = [...st.bowlers].sort((a,b)=>b.w-a.w)[0];
          return bw ? `${bw.name} has ${bw.w}/${bw.r} in ${bw.o} overs (Econ ${bw.econ}).` : 'No bowling figures yet.';
        }
        if (/run rate|score|crr/.test(q)) return `${st.batTeam} are ${st.runs}/${st.wickets} in ${st.overs} overs (CRR ${st.crr}).`;
        if (/won|result|status/.test(q)) return `Match is currently LIVE: ${st.batTeam} ${st.runs}/${st.wickets} (${st.overs}).`;
      } else if (pastM) {
        if (/won|result|status/.test(q)) return pastM.result;
        if (/top scorer|most runs|highest/.test(q)) return pastM.highlights[0];
        if (/bowl|wicket/.test(q)) return pastM.highlights[1] || pastM.result;
      }
      return `I can only answer using recorded match data. That detail is not available in the stored match log.`;
    }

    // ==================== NEWS MANAGEMENT ====================
    function getNewsForDate(dateStr) {
      try {
        const raw = safeStorage.get(NEWS_PREFIX + dateStr);
        if (raw) return JSON.parse(raw);
      } catch {}
      return dateStr === '2026-12-23' ? ARCHIVE_NEWS_2026_12_23 : DEFAULT_NEWS_2026_12_24;
    }

    function setNewsCategory(cat) {
      newsCategory = cat;
      document.querySelectorAll('.ncat-btn').forEach(b => {
        const active = b.dataset.ncat === cat;
        b.className = active
          ? 'ncat-btn px-3 py-1 rounded-full text-xs font-bold border transition shrink-0 bg-cyanAI/15 border-cyanAI/40 text-cyanAI'
          : 'ncat-btn px-3 py-1 rounded-full text-xs font-bold border transition shrink-0 bg-surface border-slateline text-slate-300 hover:text-white';
      });
      renderNewsGrid();
    }

    function handleNewsDateChange(d) {
      newsDate = d;
      renderNewsGrid();
    }

    function renderNewsGrid() {
      const items = getNewsForDate(newsDate);
      const filtered = newsCategory === 'All' ? items : items.filter(n => n.category === newsCategory);
      const badge = document.getElementById('newsSourceBadge');
      const cfg = getAiConfig();
      const hasCustom = !!safeStorage.get(NEWS_PREFIX + newsDate);
      badge.textContent = hasCustom && cfg?.key ? `Refreshed via ${cfg.provider.toUpperCase()}` : (newsDate === TODAY_DATE ? 'Pre-seeded Dec 24' : 'Archive Dec 23');

      const grid = document.getElementById('newsGrid');
      grid.innerHTML = filtered.map(n => `
        <article onclick="openNewsModal(${n.rank})" class="cursor-pointer rounded-2xl bg-surface border border-slateline p-4 card-hover flex gap-3.5 items-start">
          <div class="w-9 h-9 rounded-xl bg-obsidian border border-slateline flex items-center justify-center text-sm font-black text-goldHit tabular-nums shrink-0">#${n.rank}</div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center flex-wrap gap-2 mb-1">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyanAI/15 text-cyanAI border border-cyanAI/30">${escapeHtml(n.category)}</span>
              <span class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(n.publishedAt)} · ${escapeHtml(n.readTime || '2 min')}</span>
            </div>
            <h3 class="text-sm font-extrabold text-white leading-snug line-clamp-2">${escapeHtml(n.title)}</h3>
            <p class="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">${escapeHtml(n.summary)}</p>
          </div>
        </article>`).join('');
    }

    async function refreshDailyNewsAI() {
      const cfg = getAiConfig();
      const notice = document.getElementById('newsInlineNotice');
      if (!cfg || !cfg.key) {
        notice.classList.remove('hidden');
        notice.innerHTML = `<span>No AI API key configured. Add your Gemini, Groq, or OpenRouter key to fetch live Top 10 news.</span>
          <button onclick="openAIKeyModal()" class="px-3 py-1 rounded-lg bg-goldHit text-obsidian font-black text-[11px]">Add API Key</button>`;
        return;
      }
      notice.classList.add('hidden');
      const grid = document.getElementById('newsGrid');
      grid.innerHTML = Array(6).fill(`<div class="h-28 rounded-2xl shimmer-card border border-slateline"></div>`).join('');

      const res = await callUserAI({
        system: 'Return strictly a JSON array of 10 cricket news items focusing on Indian and world cricket. Each object must have: rank (1-10), category ("India"|"IPL 2027"|"Women"|"World Cricket"), title, summary (2 concise sentences), readTime, publishedAt, bullets (array of 3 short strings). No markdown fences.',
        prompt: `Provide the Top 10 cricket news briefing for ${newsDate}.`,
        jsonMode: true,
        useSearchGrounding: cfg.provider === 'gemini' && cfg.grounding !== false,
        timeoutMs: 22000
      });

      if (res.ok) {
        try {
          const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
          const parsed = JSON.parse(cleaned);
          const arr = Array.isArray(parsed) ? parsed : (parsed.items || parsed.news || []);
          if (arr.length >= 3) {
            safeStorage.set(NEWS_PREFIX + newsDate, JSON.stringify(arr.slice(0, 10)));
            showToast(`Refreshed Top ${arr.length} daily cricket news via ${cfg.provider.toUpperCase()}!`, 'emerald');
            renderNewsGrid();
            return;
          }
        } catch {}
      }
      notice.classList.remove('hidden');
      notice.innerHTML = `<span>Could not parse live AI response (${escapeHtml(res.error || 'format error')}). Showing cached Dec 24 edition.</span>`;
      renderNewsGrid();
    }

    function openNewsModal(rank) {
      const n = getNewsForDate(newsDate).find(x => x.rank === rank);
      if (!n) return;
      document.getElementById('newsModalBody').innerHTML = `
        <div class="flex items-center gap-2 mb-2">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-goldHit/20 text-goldHit">#${n.rank}</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyanAI/15 text-cyanAI">${escapeHtml(n.category)}</span>
          <span class="text-[11px] text-slate-400">${escapeHtml(n.publishedAt)}</span>
        </div>
        <h2 id="newsModalTitle" class="text-base sm:text-lg font-black text-white leading-snug">${escapeHtml(n.title)}</h2>
        <p class="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed">${escapeHtml(n.summary)}</p>
        <div class="mt-4 pt-3 border-t border-slateline">
          <h3 class="text-[10px] font-bold uppercase tracking-wider text-emeraldLive mb-2">AI Key Takeaways</h3>
          <ul class="list-disc list-inside text-xs text-slate-200 space-y-1.5">
            ${(n.bullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join('')}
          </ul>
        </div>`;
      document.getElementById('newsModal').classList.remove('hidden');
    }
    function closeNewsModal() { document.getElementById('newsModal').classList.add('hidden'); }

    // ==================== RENDER MATCHES DECK ====================
    function setMatchFilter(f) {
      matchFilter = f;
      document.querySelectorAll('.mfilter-btn').forEach(b => {
        const active = b.dataset.mfilter === f;
        b.className = active
          ? 'mfilter-btn px-3 py-1.5 rounded-full text-xs font-bold border transition shrink-0 bg-emeraldLive/15 border-emeraldLive/40 text-emeraldLive'
          : 'mfilter-btn px-3 py-1.5 rounded-full text-xs font-bold border transition shrink-0 bg-surface border-slateline text-slate-300 hover:text-white';
      });
      renderMatchesGrid();
    }

    function renderMatchesGrid() {
      const liveCards = Object.values(DB.liveMatches).map(m => {
        const st = computeStats(m.balls, m, m.innings);
        return { kind: 'live', id: m.id, format: m.format, series: m.series, venue: m.venue, teams: m.teams, scoreLine: `${st.batTeam} ${st.runs}/${st.wickets} (${st.overs})`, sub: m.dateText, cta: 'Watch Live →' };
      });
      const pastCards = PAST_MATCHES.map(m => ({ kind: 'past', id: m.id, format: m.format, series: m.series, venue: m.venue, teams: m.teams, scores: m.scores, sub: m.result, cta: 'Full Scorecard →' }));
      const upCards = UPCOMING_MATCHES.map(m => ({ kind: 'upcoming', id: m.id, format: m.format, series: m.series, venue: m.venue, teams: m.teams, dateText: `${m.dateText} · ${m.kickoffIST}`, sub: m.preview, cta: 'Match Preview →' }));

      let list = [...liveCards, ...pastCards, ...upCards];
      if (matchFilter !== 'all') list = list.filter(x => x.kind === matchFilter);

      document.getElementById('matchesCardGrid').innerHTML = list.map(c => {
        const statusBadge = c.kind === 'live'
          ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-crimsonLive/15 text-crimsonLive border border-crimsonLive/40"><span class="w-1.5 h-1.5 rounded-full bg-crimsonLive live-dot"></span>LIVE SIM</span>`
          : (c.kind === 'past'
            ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emeraldLive/15 text-emeraldLive border border-emeraldLive/30">RESULT</span>`
            : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-goldHit/15 text-goldHit border border-goldHit/30">UPCOMING</span>`);

        const scoreHtml = c.kind === 'live'
          ? `<div class="text-base font-black text-white tabular-nums mt-2">${escapeHtml(c.scoreLine)}</div>`
          : (c.kind === 'past'
            ? `<div class="space-y-1 mt-2 text-xs font-bold text-white tabular-nums">${c.teams.map(t => `<div class="flex justify-between"><span>${t}</span><span>${escapeHtml(c.scores[t] || '')}</span></div>`).join('')}</div>`
            : `<div class="text-xs font-bold text-goldHit mt-2 tabular-nums">${escapeHtml(c.dateText)}</div>`);

        const clickAction = c.kind === 'upcoming' ? `openPreviewModal('${c.id}')` : `openMatch('${c.id}')`;

        return `
          <div onclick="${clickAction}" role="button" tabindex="0" class="min-w-[82%] sm:min-w-[300px] md:min-w-0 snap-start cursor-pointer rounded-2xl bg-surface border border-slateline p-4 card-hover flex flex-col justify-between gap-2">
            <div>
              <div class="flex items-center justify-between gap-2 mb-2">
                <span class="text-[10px] font-bold text-slate-400 truncate">${escapeHtml(c.series)}</span>
                <span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-obsidian border border-slateline text-slate-300 shrink-0">${c.format}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  ${teamBadgeSvg(c.teams[0], 'sm')}
                  <span class="text-xs font-black text-white">${c.teams[0]}</span>
                  <span class="text-[10px] text-slate-500">vs</span>
                  ${teamBadgeSvg(c.teams[1], 'sm')}
                  <span class="text-xs font-black text-white">${c.teams[1]}</span>
                </div>
                ${statusBadge}
              </div>
              ${scoreHtml}
              <p class="text-[11px] ${c.kind === 'past' ? 'text-emeraldLive font-semibold' : 'text-slate-400'} mt-1.5 line-clamp-2">${escapeHtml(c.sub)}</p>
            </div>
            <div class="pt-2 border-t border-slateline/60 flex items-center justify-between text-[11px]">
              <span class="text-slate-500 truncate">${escapeHtml(c.venue)}</span>
              <span class="font-bold text-cyanAI shrink-0">${c.cta}</span>
            </div>
          </div>`;
      }).join('');
    }

    // ==================== NAVIGATION ====================
    function navigateView(v) {
      currentView = v;
      document.getElementById('view-home').classList.toggle('hidden', v !== 'home');
      document.getElementById('view-match').classList.toggle('hidden', v !== 'match');
      document.getElementById('view-apilab').classList.toggle('hidden', v !== 'apilab');
      document.querySelectorAll('.header-nav-btn').forEach(b => {
        const active = b.dataset.nav === v;
        b.className = active
          ? 'header-nav-btn px-3 py-1.5 rounded-lg text-xs font-bold transition bg-surfaceElevated text-emeraldLive flex items-center gap-1.5'
          : 'header-nav-btn px-3 py-1.5 rounded-lg text-xs font-bold transition text-slate-300 hover:text-white flex items-center gap-1.5';
      });
      if (v === 'home') { renderMatchesGrid(); renderNewsGrid(); }
      if (v === 'match') renderMatchCentre();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function openMatch(id) {
      activeMatchId = id;
      scorecardInnIdx = 0;
      isConnected = true;
      document.getElementById('mcOfflineBanner').classList.add('hidden');
      if (DB.liveMatches[id]) syncRenderedForMatch(id);
      navigateView('match');
    }

    function jumpToNews() {
      navigateView('home');
      setTimeout(() => document.getElementById('newsSection')?.scrollIntoView({ behavior: 'smooth' }), 80);
    }

    function switchMcTab(t) {
      activeMcTab = t;
      document.querySelectorAll('.mc-panel').forEach(p => p.classList.add('hidden'));
      document.getElementById(`mctab-${t}`).classList.remove('hidden');
      document.querySelectorAll('.mctab-btn').forEach(b => {
        const active = b.dataset.mctab === t;
        b.className = active
          ? 'mctab-btn flex-1 min-w-[90px] py-2 px-2.5 rounded-lg text-xs font-bold transition bg-obsidian text-emeraldLive border border-slateline'
          : 'mctab-btn flex-1 min-w-[90px] py-2 px-2.5 rounded-lg text-xs font-bold transition text-slate-400 hover:text-white border border-transparent';
      });
      renderMatchCentre();
    }

    // ==================== RENDER MATCH CENTRE ====================
    function renderMatchCentre() {
      const liveM = DB.liveMatches[activeMatchId];
      const pastM = PAST_MATCHES.find(x => x.id === activeMatchId);
      const isLive = !!liveM;

      document.getElementById('mcCountdownPill').classList.toggle('hidden', !isLive);
      document.getElementById('mcCountdownPill').classList.toggle('inline-flex', isLive);
      document.getElementById('mcLastBallsWrap').classList.toggle('hidden', !isLive);
      document.getElementById('mcMiniStats').classList.toggle('hidden', !isLive);
      renderDisconnectBtn();

      if (isLive) {
        const balls = clientRenderedBalls[activeMatchId] || liveM.balls;
        const st = computeStats(balls, liveM, liveM.innings);
        document.getElementById('mcTitle').textContent = liveM.title;
        document.getElementById('mcMeta').textContent = `${liveM.series} · ${liveM.venue}`;
        document.getElementById('mcStatusBadge').className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border border-crimsonLive/40 bg-crimsonLive/15 text-crimsonLive tabular-nums';
        document.getElementById('mcStatusBadge').innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-crimsonLive live-dot"></span>LIVE SIM`;
        document.getElementById('mcBattingBadge').innerHTML = teamBadgeSvg(st.batTeam, 'lg');
        document.getElementById('mcBattingShort').textContent = st.batTeam;
        document.getElementById('mcScoreMain').textContent = `${st.runs}/${st.wickets}`;
        document.getElementById('mcOversMain').textContent = `(${st.overs})`;
        document.getElementById('mcCRR').textContent = st.crr;
        document.getElementById('mcContextLine').textContent = liveM.innings === 2 && liveM.target
          ? `Target: ${liveM.target} · Need ${Math.max(0, liveM.target - st.runs)} runs`
          : `${liveM.dateText}${liveM.freeHit ? ' • FREE HIT NEXT!' : ''}`;

        document.getElementById('mcLastBalls').innerHTML = st.lastSix.map(b => renderBallBadge(b.outcome, true)).join('');
        document.getElementById('mcMiniStats').innerHTML = `
          <div class="rounded-xl bg-obsidian border border-slateline px-3 py-2 text-xs tabular-nums">
            <div class="flex justify-between font-bold text-white"><span>${st.striker.name}*</span><span>${st.striker.r}(${st.striker.b})</span></div>
            <div class="flex justify-between text-slate-400 mt-0.5"><span>${st.nonStriker.name}</span><span>${st.nonStriker.r}(${st.nonStriker.b})</span></div>
          </div>
          <div class="rounded-xl bg-obsidian border border-slateline px-3 py-2 text-xs tabular-nums flex justify-between items-center">
            <span class="font-bold text-cyanAI truncate">${st.bowler.name}</span>
            <span class="text-slate-200 font-semibold">${st.bowler.w}-${st.bowler.r} (${Math.floor(st.bowler.legalBalls/6)}.${st.bowler.legalBalls%6})</span>
          </div>`;

        // Feed
        document.getElementById('mcFeedCount').textContent = `${balls.length} deliveries`;
        document.getElementById('mcFeedList').innerHTML = [...balls].reverse().slice(0, 40).map(b => `
          <article class="rounded-xl bg-surface border border-slateline p-3 flex items-start gap-3 pop-in">
            ${renderBallBadge(b.outcome)}
            <div class="flex-1 min-w-0">
              <div class="flex items-center flex-wrap gap-2">
                <span class="text-xs font-black text-white tabular-nums">${b.overLabel}</span>
                <span class="text-xs font-semibold text-slate-200">${b.bowler} to ${b.batter}</span>
                <span class="text-[10px] text-slate-400 tabular-nums">${b.speedKmh || 138} km/h</span>
                ${replayedSeqs.has(b.seq) ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-goldHit/20 text-goldHit border border-goldHit/40">REPLAYED</span>` : ''}
                <span class="ml-auto font-mono text-[10px] text-slate-500 tabular-nums">#${b.seq}</span>
              </div>
              <p class="text-xs text-slate-300 mt-1 leading-relaxed">${escapeHtml(b.commentary)}</p>
            </div>
          </article>`).join('');

        // OVER-BY-OVER Scorecard Sync Banner
        document.getElementById('scSyncBanner').classList.remove('hidden');
        document.getElementById('scSyncText').textContent = `Scorecard updates over-by-over · Synced through Over ${liveM.syncedOverLimit}.0 (Live ball feed is at Over ${st.overs})`;
        const syncStats = computeStats(liveM.balls, liveM, liveM.innings, liveM.syncedOverLimit);
        renderScorecardTables([{
          team: syncStats.batTeam, score: `${syncStats.runs}/${syncStats.wickets}`, overs: syncStats.overs,
          crr: syncStats.crr, extras: `${syncStats.extras.total} (wd ${syncStats.extras.wd}, nb ${syncStats.extras.nb})`,
          batters: syncStats.batters, bowlers: syncStats.bowlers, fow: syncStats.fow
        }]);

        // Predictions
        renderPredictionsPanel(liveM, st);
      } else if (pastM) {
        document.getElementById('mcTitle').textContent = pastM.title;
        document.getElementById('mcMeta').textContent = `${pastM.series} · ${pastM.venue} · ${pastM.dateText}`;
        document.getElementById('mcStatusBadge').className = 'inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border border-emeraldLive/40 bg-emeraldLive/15 text-emeraldLive';
        document.getElementById('mcStatusBadge').textContent = 'COMPLETED · STORED';
        document.getElementById('mcBattingBadge').innerHTML = teamBadgeSvg(pastM.teams[1], 'lg');
        document.getElementById('mcBattingShort').textContent = pastM.teams[1];
        document.getElementById('mcScoreMain').textContent = pastM.scores[pastM.teams[1]];
        document.getElementById('mcOversMain').textContent = '';
        document.getElementById('mcCRR').textContent = 'FT';
        document.getElementById('mcContextLine').textContent = pastM.result;

        document.getElementById('mcFeedCount').textContent = 'Stored match highlights';
        document.getElementById('mcFeedList').innerHTML = pastM.highlights.map((h, i) => `
          <div class="rounded-xl bg-surface border border-slateline p-3.5 text-xs text-slate-200 flex gap-3">
            <span class="font-black text-goldHit">#${i + 1}</span><span>${escapeHtml(h)}</span>
          </div>`).join('');

        document.getElementById('scSyncBanner').classList.add('hidden');
        document.getElementById('scSummaryBox').classList.remove('hidden');
        document.getElementById('scSummaryBox').innerHTML = `
          <div class="rounded-xl bg-surface border border-goldHit/40 p-3.5">
            <div class="text-xs font-black text-goldHit mb-1.5">AI 3-Highlight Match Summary</div>
            <ul class="list-disc list-inside text-xs text-slate-300 space-y-1">${pastM.highlights.map(h => `<li>${escapeHtml(h)}</li>`).join('')}</ul>
          </div>`;
        renderScorecardTables(pastM.innings);
      }

      renderChatPanel();
    }

    function manualSyncScorecardNow() {
      const m = DB.liveMatches[activeMatchId];
      if (!m) return;
      const st = computeStats(m.balls, m, m.innings);
      m.syncedOverLimit = st.currentOverIdx + 1;
      saveDB(DB);
      showToast(`Scorecard manually synced through Over ${st.overs}!`, 'cyan');
      renderMatchCentre();
    }

    function renderScorecardTables(inningsArr) {
      const tabsEl = document.getElementById('scInningsTabs');
      tabsEl.innerHTML = inningsArr.map((inn, idx) => `
        <button onclick="scorecardInnIdx=${idx}; renderMatchCentre()" class="px-3 py-1 rounded-md text-xs font-bold ${scorecardInnIdx === idx ? 'bg-surface text-emeraldLive' : 'text-slate-400 hover:text-white'}">${inn.team} (${inn.score})</button>`).join('');

      const inn = inningsArr[scorecardInnIdx] || inningsArr[0];
      if (!inn) return;
      document.getElementById('scTablesContainer').innerHTML = `
        <div>
          <h4 class="text-xs font-black uppercase tracking-wider text-emeraldLive mb-2">${inn.team} Batting — ${inn.score} (${inn.overs} ov, CRR ${inn.crr})</h4>
          <table class="w-full text-xs tabular-nums">
            <thead><tr class="text-slate-400 border-b border-slateline text-left"><th class="py-1.5">Batter</th><th class="py-1.5 text-right">R</th><th class="py-1.5 text-right">B</th><th class="py-1.5 text-right">4s</th><th class="py-1.5 text-right">6s</th><th class="py-1.5 text-right">SR</th></tr></thead>
            <tbody class="divide-y divide-slateline/50">
              ${inn.batters.map(bt => `<tr><td class="py-2"><div class="font-bold text-white">${escapeHtml(bt.name)}</div><div class="text-[10px] text-slate-500">${escapeHtml(bt.out)}</div></td><td class="py-2 text-right font-black text-white">${bt.r}</td><td class="py-2 text-right text-slate-300">${bt.b}</td><td class="py-2 text-right text-goldHit">${bt.f}</td><td class="py-2 text-right text-cyanAI">${bt.s}</td><td class="py-2 text-right text-slate-400">${bt.sr}</td></tr>`).join('')}
            </tbody>
          </table>
          <div class="mt-2 text-[11px] text-slate-400">Extras: <strong class="text-white">${escapeHtml(inn.extras)}</strong></div>
          ${inn.fow?.length ? `<div class="mt-2 text-[11px] text-slate-400">Fall of Wickets: <span class="text-slate-300">${escapeHtml(inn.fow.join(', '))}</span></div>` : ''}
        </div>
        <div>
          <h4 class="text-xs font-black uppercase tracking-wider text-cyanAI mb-2">Bowling</h4>
          <table class="w-full text-xs tabular-nums">
            <thead><tr class="text-slate-400 border-b border-slateline text-left"><th class="py-1.5">Bowler</th><th class="py-1.5 text-right">O</th><th class="py-1.5 text-right">M</th><th class="py-1.5 text-right">R</th><th class="py-1.5 text-right">W</th><th class="py-1.5 text-right">Econ</th></tr></thead>
            <tbody class="divide-y divide-slateline/50">
              ${inn.bowlers.map(bw => `<tr><td class="py-2 font-bold text-white">${escapeHtml(bw.name)}</td><td class="py-2 text-right text-slate-300">${bw.o}</td><td class="py-2 text-right text-slate-400">${bw.m || 0}</td><td class="py-2 text-right text-slate-300">${bw.r}</td><td class="py-2 text-right font-black text-crimsonLive">${bw.w}</td><td class="py-2 text-right text-slate-400">${bw.econ}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    }

    function renderBallBadge(out, small = false) {
      const sz = small ? 'w-7 h-7 text-[11px]' : 'w-9 h-9 text-xs';
      let cls = 'bg-slate-800 text-slate-200 border-slate-700';
      if (out === 'W') cls = 'bg-crimsonLive/20 text-crimsonLive border-crimsonLive/50';
      else if (out === '6') cls = 'bg-cyanAI/20 text-cyanAI border-cyanAI/50';
      else if (out === '4') cls = 'bg-goldHit/20 text-goldHit border-goldHit/50';
      else if (out === '0') cls = 'bg-obsidian text-slate-400 border-slateline';
      else if (out === 'Wd' || out === 'Nb') cls = 'bg-purple-500/20 text-purple-300 border-purple-500/40';
      else cls = 'bg-emeraldLive/15 text-emeraldLive border-emeraldLive/40';
      return `<span class="${sz} rounded-full border font-black inline-flex items-center justify-center shrink-0 tabular-nums ${cls}">${out === '0' ? '•' : out}</span>`;
    }

    // ==================== PREDICTIONS & LEADERBOARD ====================
    function renderPredictionsPanel(liveM, st) {
      const nextOverIdx = st.currentOverIdx + 1;
      document.getElementById('predTargetLabel').textContent = `Target: ${liveM.title} • Innings ${liveM.innings}, Over ${nextOverIdx + 1}`;
      const existing = currentUser && DB.predictions.find(p => p.matchId === liveM.id && p.userId === currentUser.id && p.innings === liveM.innings && p.over === nextOverIdx);
      const badge = document.getElementById('predStatusBadge');
      const btns = document.querySelectorAll('.pred-btn');
      if (existing) {
        badge.textContent = `PICKED ${existing.bucket}`;
        badge.className = 'px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-goldHit/15 text-goldHit border border-goldHit/40';
        btns.forEach(b => b.disabled = true);
      } else {
        badge.textContent = 'OPEN';
        badge.className = 'px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emeraldLive/15 text-emeraldLive border border-emeraldLive/40';
        btns.forEach(b => b.disabled = false);
      }

      const my = currentUser ? DB.predictions.filter(p => p.userId === currentUser.id) : [];
      document.getElementById('predHistory').innerHTML = my.length
        ? my.slice(0, 6).map(p => `<div class="flex justify-between px-2.5 py-1.5 rounded-lg bg-obsidian border border-slateline tabular-nums"><span>Inn ${p.innings}, Ov ${p.over + 1} · <strong>${p.bucket}</strong></span><span class="${p.status === 'pending' ? 'text-cyanAI' : 'text-goldHit font-bold'}">${p.status === 'pending' ? 'Pending' : `${p.actualRuns} runs (+${p.points})`}</span></div>`).join('')
        : `<p class="text-slate-500 italic">No predictions yet.</p>`;

      const lb = [...DB.users].filter(u => u.role === 'fan').sort((a,b)=>b.points-a.points);
      document.getElementById('leaderboardList').innerHTML = lb.map((u, i) => `
        <div class="flex items-center justify-between px-3 py-2 rounded-xl border ${currentUser?.id === u.id ? 'bg-goldHit/10 border-goldHit/40' : 'bg-obsidian border-slateline'}">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-5 font-black ${i === 0 ? 'text-goldHit' : 'text-slate-500'}">#${i + 1}</span>
            <div class="truncate">
              <div class="font-bold text-white truncate">${escapeHtml(u.name)}</div>
              <div class="text-[9px] text-slate-400">Exact: ${u.exactHits || 0} · Streak: ${u.streak || 0}🔥</div>
            </div>
          </div>
          <span class="font-black text-emeraldLive shrink-0">${u.points} pts</span>
        </div>`).join('');
    }

    async function submitPrediction(bucket) {
      if (!currentUser) { openAuthModal(); return; }
      const m = DB.liveMatches[activeMatchId];
      if (!m) return;
      const st = computeStats(m.balls, m, m.innings);
      const res = await apiClient.request('POST', `/api/matches/${m.id}/predictions`, { innings: m.innings, over: st.currentOverIdx + 1, bucket });
      const fb = document.getElementById('predFeedback');
      fb.classList.remove('hidden');
      if (res.status >= 400) {
        fb.className = 'rounded-lg px-3 py-2 text-xs font-semibold bg-crimsonLive/15 border border-crimsonLive/40 text-crimsonLive';
        fb.textContent = `HTTP ${res.status}: ${res.data.error}`;
      } else {
        fb.className = 'rounded-lg px-3 py-2 text-xs font-semibold bg-emeraldLive/15 border border-emeraldLive/40 text-emeraldLive';
        fb.textContent = `Locked "${bucket}" for Over ${st.currentOverIdx + 2}!`;
        renderMatchCentre();
      }
    }

    // ==================== CHAT ====================
    function renderChatPanel() {
      const box = document.getElementById('chatMessagesBox');
      const msgs = DB.chats[activeMatchId] || [];
      box.innerHTML = msgs.length
        ? msgs.map(m => `
          <div class="flex flex-col ${currentUser?.id === m.userId ? 'items-end' : 'items-start'}">
            <div class="max-w-[85%] rounded-xl px-3 py-2 border ${currentUser?.id === m.userId ? 'bg-emeraldLive/15 border-emeraldLive/40' : 'bg-obsidian border-slateline'}">
              <div class="flex items-center gap-2 mb-0.5"><span class="text-[10px] font-bold text-cyanAI">${escapeHtml(m.userName)}</span><span class="text-[9px] text-slate-500 tabular-nums">${new Date(m.ts).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}</span></div>
              <p class="text-xs text-slate-100">${escapeHtml(m.text)}</p>
            </div>
          </div>`).join('')
        : `<div class="text-center text-xs text-slate-500 py-8">Start the match banter!</div>`;
      box.scrollTop = box.scrollHeight;
      updateChatQuota();
    }

    function updateChatQuota() {
      const now = Date.now();
      chatTimestamps = chatTimestamps.filter(t => now - t < 10000);
      const q = document.getElementById('chatQuotaBadge');
      if (q) {
        q.textContent = `${chatTimestamps.length} / 5 in 10s`;
        q.className = chatTimestamps.length >= 5
          ? 'px-2 py-0.5 rounded-md font-bold bg-crimsonLive/20 text-crimsonLive border border-crimsonLive/40'
          : 'px-2 py-0.5 rounded-md font-bold bg-emeraldLive/15 text-emeraldLive border border-emeraldLive/30';
      }
    }

    async function handleChatSend(e) {
      e.preventDefault();
      const input = document.getElementById('chatInput');
      const err = document.getElementById('chatErrorAlert');
      err.classList.add('hidden');
      const res = await apiClient.request('POST', `/api/matches/${activeMatchId}/chat`, { text: input.value });
      if (res.status >= 400) {
        err.classList.remove('hidden');
        err.textContent = `HTTP ${res.status}: ${res.data.error}`;
      } else {
        input.value = '';
        renderChatPanel();
      }
      updateChatQuota();
    }

    // ==================== ASK + VOICE ====================
    function quickAsk(q) { document.getElementById('askInput').value = q; handleAskSubmit(new Event('submit')); }
    async function handleAskSubmit(e) {
      e.preventDefault();
      const input = document.getElementById('askInput');
      const q = input.value.trim(); if (!q) return; input.value = '';
      const box = document.getElementById('askTranscript');
      box.innerHTML += `<div class="text-xs text-white text-right"><span class="inline-block bg-surface border border-slateline rounded-xl px-3 py-2">${escapeHtml(q)}</span></div>`;
      const pid = 'p_' + Date.now();
      box.innerHTML += `<div id="${pid}" class="text-xs shimmer-text">Checking stored match data...</div>`;
      box.scrollTop = box.scrollHeight;
      const res = await apiClient.request('POST', `/api/matches/${activeMatchId}/ask`, { question: q });
      const el = document.getElementById(pid);
      if (el) { el.className = 'text-xs text-slate-200 leading-relaxed'; el.innerHTML = `<span class="text-cyanAI font-bold">AI:</span> ${escapeHtml(res.data.answer)}`; }
      box.scrollTop = box.scrollHeight;
    }

    function startVoiceAsk() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { showToast('Voice input not supported in this browser.', 'gold'); return; }
      const rec = new SR(); rec.lang = 'en-IN';
      const btn = document.getElementById('voiceAskBtn'); btn.classList.add('voice-listening');
      rec.onresult = (ev) => { document.getElementById('askInput').value = ev.results[0][0].transcript; handleAskSubmit(new Event('submit')); };
      rec.onend = () => btn.classList.remove('voice-listening');
      rec.start();
    }

    // ==================== API LAB ====================
    function selectApiPreset(method, path, body) {
      document.getElementById('apiMethodSelect').value = method;
      document.getElementById('apiPathInput').value = path;
      document.getElementById('apiBodyInput').value = body || '';
    }
    async function runApiLabRequest() {
      const method = document.getElementById('apiMethodSelect').value;
      const path = document.getElementById('apiPathInput').value;
      let body = null;
      const raw = document.getElementById('apiBodyInput').value.trim();
      if (method === 'POST' && raw) { try { body = JSON.parse(raw); } catch { showToast('Invalid JSON body', 'crimson'); return; } }
      const res = await apiClient.request(method, path, body);
      const st = document.getElementById('apiLabStatus');
      st.textContent = `Status: HTTP ${res.status}`;
      st.className = res.status < 400 ? 'font-mono text-xs font-bold text-emeraldLive' : 'font-mono text-xs font-bold text-crimsonLive';
      document.getElementById('apiLabLatency').textContent = `${res.latencyMs} ms`;
      document.getElementById('apiLabOutput').textContent = JSON.stringify(res.data, null, 2);
    }
    function copyApiCurl() {
      const method = document.getElementById('apiMethodSelect').value;
      const path = document.getElementById('apiPathInput').value;
      const ta = document.createElement('textarea');
      ta.value = `curl -X ${method} "http://localhost:3000${path}"`;
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      showToast('cURL copied to clipboard!', 'cyan');
    }

    // ==================== MODALS & AUTH ====================
    function openAIKeyModal() {
      const cfg = getAiConfig();
      if (cfg) {
        document.getElementById('aiProviderSelect').value = cfg.provider || 'gemini';
        document.getElementById('aiModelInput').value = cfg.model || 'gemini-2.5-flash';
        document.getElementById('aiKeyInput').value = cfg.key || '';
        document.getElementById('aiGroundingCheckbox').checked = cfg.grounding !== false;
      }
      renderAiFeatureMatrix();
      document.getElementById('aiKeyModal').classList.remove('hidden');
    }
    function closeAIKeyModal() { document.getElementById('aiKeyModal').classList.add('hidden'); }
    function handleAiProviderChange(p) {
      const defaults = { gemini: 'gemini-2.5-flash', groq: 'llama-3.3-70b-versatile', openrouter: 'openai/gpt-4o-mini' };
      document.getElementById('aiModelInput').value = defaults[p] || 'gemini-2.5-flash';
      document.getElementById('geminiGroundingWrap').classList.toggle('hidden', p !== 'gemini');
    }
    function toggleAiKeyVisibility() {
      const inp = document.getElementById('aiKeyInput');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    }
    function saveAiConfig() {
      const cfg = {
        provider: document.getElementById('aiProviderSelect').value,
        model: document.getElementById('aiModelInput').value.trim(),
        key: document.getElementById('aiKeyInput').value.trim(),
        grounding: document.getElementById('aiGroundingCheckbox').checked
      };
      safeStorage.set(AI_CFG_KEY, JSON.stringify(cfg));
      updateAiHeaderUI();
      showToast('AI API key saved locally in browser!', 'emerald');
      closeAIKeyModal();
    }
    function removeAiConfig() {
      safeStorage.remove(AI_CFG_KEY);
      document.getElementById('aiKeyInput').value = '';
      updateAiHeaderUI();
      showToast('API key removed. Using built-in engine.', 'slate');
    }
    async function testAiConnection() {
      const box = document.getElementById('aiTestResult');
      box.classList.remove('hidden');
      box.className = 'rounded-lg px-3 py-2 text-xs font-semibold bg-cyanAI/10 border border-cyanAI/30 text-cyanAI';
      box.textContent = 'Testing connection...';
      // Temp save to test
      const tempCfg = { provider: document.getElementById('aiProviderSelect').value, model: document.getElementById('aiModelInput').value.trim(), key: document.getElementById('aiKeyInput').value.trim(), grounding: false };
      const prev = safeStorage.get(AI_CFG_KEY);
      safeStorage.set(AI_CFG_KEY, JSON.stringify(tempCfg));
      const res = await callUserAI({ prompt: 'Reply with OK', timeoutMs: 8000 });
      if (prev) safeStorage.set(AI_CFG_KEY, prev); else safeStorage.remove(AI_CFG_KEY);
      if (res.ok) {
        box.className = 'rounded-lg px-3 py-2 text-xs font-semibold bg-emeraldLive/15 border border-emeraldLive/40 text-emeraldLive';
        box.textContent = 'Connection verified! Ready to save.';
      } else {
        box.className = 'rounded-lg px-3 py-2 text-xs font-semibold bg-crimsonLive/15 border border-crimsonLive/40 text-crimsonLive';
        box.textContent = `Test failed: ${res.error}`;
      }
    }

    function openPreviewModal(id) {
      const m = UPCOMING_MATCHES.find(x => x.id === id);
      if (!m) return;
      const isRem = !!reminders[id];
      document.getElementById('previewBody').innerHTML = `
        <div class="flex items-center gap-2 mb-2">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-goldHit/15 text-goldHit border border-goldHit/30">UPCOMING · ${m.format}</span>
        </div>
        <h2 id="previewTitle" class="text-base font-black text-white">${escapeHtml(m.title)}</h2>
        <p class="text-xs text-slate-400 mt-0.5">${escapeHtml(m.venue)} · ${escapeHtml(m.dateText)} (${escapeHtml(m.kickoffIST)})</p>
        <p class="text-xs text-slate-200 mt-3 leading-relaxed">${escapeHtml(m.preview)}</p>
        <div class="mt-3 p-3 rounded-xl bg-obsidian border border-slateline text-xs">
          <div class="font-bold text-cyanAI mb-1">Pitch Report</div>
          <p class="text-slate-300">${escapeHtml(m.pitchReport)}</p>
        </div>
        <div class="mt-3">
          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Key Players to Watch</div>
          <div class="flex flex-wrap gap-1.5">${m.playersToWatch.map(p => `<span class="px-2 py-1 rounded-lg bg-obsidian border border-slateline text-[11px] font-semibold text-white">${escapeHtml(p)}</span>`).join('')}</div>
        </div>
        <button onclick="toggleReminder('${m.id}')" class="mt-4 w-full py-2.5 rounded-xl font-black text-xs transition ${isRem ? 'bg-emeraldLive/20 border border-emeraldLive/50 text-emeraldLive' : 'bg-goldHit text-obsidian hover:bg-amber-400'}">
          ${isRem ? '✓ Reminder Saved' : 'Remind Me Before Toss'}
        </button>`;
      document.getElementById('previewModal').classList.remove('hidden');
    }
    function closePreviewModal() { document.getElementById('previewModal').classList.add('hidden'); }
    function toggleReminder(id) {
      reminders[id] = !reminders[id];
      safeStorage.set(REMIND_KEY, JSON.stringify(reminders));
      openPreviewModal(id);
      showToast(reminders[id] ? 'Match reminder saved!' : 'Reminder removed.', 'gold');
    }

    function openAuthModal() { document.getElementById('authModal').classList.remove('hidden'); updateAuthUI(); }
    function closeAuthModal() { document.getElementById('authModal').classList.add('hidden'); }
    function openMoreSheet() { document.getElementById('moreSheet').classList.remove('hidden'); }
    function closeMoreSheet() { document.getElementById('moreSheet').classList.add('hidden'); }
    function setAuthMode(m) {
      authMode = m;
      document.getElementById('authNameInput').classList.toggle('hidden', m === 'login');
      document.getElementById('authTabLogin').className = m === 'login' ? 'flex-1 pb-2 border-b-2 border-emeraldLive text-white' : 'flex-1 pb-2 border-b-2 border-transparent text-slate-400';
      document.getElementById('authTabSignup').className = m === 'signup' ? 'flex-1 pb-2 border-b-2 border-emeraldLive text-white' : 'flex-1 pb-2 border-b-2 border-transparent text-slate-400';
      document.getElementById('authSubmitBtn').textContent = m === 'login' ? 'Log In' : 'Create Fan Account';
    }
    function quickDemoLogin(role) {
      setAuthMode('login');
      document.getElementById('authEmailInput').value = role === 'admin' ? 'admin@krikbuzz.live' : 'fan@krikbuzz.live';
      document.getElementById('authPassInput').value = role === 'admin' ? 'admin123' : 'fan123';
    }
    async function handleAuthSubmit(e) {
      e.preventDefault();
      const res = await apiClient.request('POST', authMode === 'login' ? '/api/auth/login' : '/api/auth/signup', {
        email: document.getElementById('authEmailInput').value.trim(),
        password: document.getElementById('authPassInput').value,
        name: document.getElementById('authNameInput').value.trim()
      });
      const err = document.getElementById('authErrMsg');
      if (res.status >= 400) { err.textContent = res.data.error; err.classList.remove('hidden'); return; }
      err.classList.add('hidden');
      currentToken = res.data.token; currentUser = res.data.user;
      safeStorage.set(AUTH_KEY, currentToken);
      updateAuthUI(); closeAuthModal(); renderAll();
      showToast(`Signed in as ${currentUser.name} (${currentUser.role.toUpperCase()})`, 'emerald');
    }
    function logoutUser() { currentUser = null; currentToken = null; safeStorage.remove(AUTH_KEY); updateAuthUI(); closeAuthModal(); renderAll(); }
    function updateAuthUI() {
      const btn = document.getElementById('authHeaderText');
      const strip = document.getElementById('adminStrip');
      if (currentUser) {
        btn.textContent = `${currentUser.name.split(' ')[0]} · ${currentUser.role.toUpperCase()}`;
        document.getElementById('authLoggedInView').classList.remove('hidden');
        document.getElementById('authFormsView').classList.add('hidden');
        document.getElementById('authProfileName').textContent = currentUser.name;
        document.getElementById('authProfileEmail').textContent = currentUser.email;
        const r = document.getElementById('authProfileRole');
        r.textContent = currentUser.role;
        r.className = currentUser.role === 'admin' ? 'px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-goldHit/20 text-goldHit' : 'px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emeraldLive/20 text-emeraldLive';
        strip.classList.toggle('hidden', currentUser.role !== 'admin');
      } else {
        btn.textContent = 'Sign In';
        document.getElementById('authLoggedInView').classList.add('hidden');
        document.getElementById('authFormsView').classList.remove('hidden');
        strip.classList.add('hidden');
      }
    }

    // ==================== ADMIN CONTROLS ====================
    function adminToggleSim() { DB.sim.running = !DB.sim.running; saveDB(DB); document.getElementById('adminPauseBtn').textContent = DB.sim.running ? 'Pause Sim' : 'Resume Sim'; scheduleNextSimTick(); }
    function adminSetPace(p) { DB.sim.pace = p; saveDB(DB); scheduleNextSimTick(); }
    async function adminTriggerBall(out) { const r = await apiClient.request('POST', `/api/matches/${activeMatchId in DB.liveMatches ? activeMatchId : 'demo'}/simulate`, { forceOutcome: out }); if (r.status >= 400) showToast(r.data.error, 'crimson'); }
    function adminEndInnings() { const m = DB.liveMatches[activeMatchId in DB.liveMatches ? activeMatchId : 'demo']; concludeInnings(m, computeStats(m.balls, m, m.innings)); }
    function adminResetActiveMatch() { DB = createInitialState(); clientRenderedBalls = {}; syncRenderedForMatch('demo'); syncRenderedForMatch('vht-man-skm'); saveDB(DB); renderAll(); showToast('Demo matches reset.', 'gold'); }

    // ==================== ALERTS, TOASTS & HELPERS ====================
    function toggleWicketPush() {
      pushEnabled = !pushEnabled;
      document.getElementById('mcPushLabel').textContent = pushEnabled ? 'Wicket Alerts On' : 'Wicket Alerts Off';
      if (pushEnabled && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      showToast(pushEnabled ? 'Wicket alerts enabled' : 'Wicket alerts disabled', pushEnabled ? 'gold' : 'slate');
    }
    function fireWicketPush(b) {
      if (pushEnabled && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('WICKET! — Krikbuzz Live', { body: `${b.batter} out (${b.overLabel})` });
      }
    }
    let alertTimer = null;
    function showAlertBanner(title, desc, tone = 'crimson') {
      document.getElementById('alertBannerTitle').textContent = title;
      document.getElementById('alertBannerDesc').textContent = desc;
      const ic = document.getElementById('alertBannerIcon');
      ic.textContent = tone === 'crimson' ? 'W' : (tone === 'gold' ? '★' : '⚡');
      document.getElementById('alertBanner').classList.remove('hidden');
      clearTimeout(alertTimer);
      alertTimer = setTimeout(dismissAlertBanner, 4200);
    }
    function dismissAlertBanner() { document.getElementById('alertBanner').classList.add('hidden'); }
    function showToast(msg, tone = 'emerald') {
      const c = document.getElementById('toastContainer');
      const d = document.createElement('div');
      const map = { emerald: 'border-emeraldLive/50 bg-emeraldLive/15 text-emeraldLive', gold: 'border-goldHit/50 bg-goldHit/15 text-goldHit', cyan: 'border-cyanAI/50 bg-cyanAI/15 text-cyanAI', crimson: 'border-crimsonLive/50 bg-crimsonLive/15 text-crimsonLive', slate: 'border-slateline bg-surface text-slate-200' };
      d.className = `pointer-events-auto rounded-xl border backdrop-blur-md px-3.5 py-2.5 text-xs font-bold shadow-xl pop-in ${map[tone] || map.slate}`;
      d.textContent = msg;
      c.appendChild(d);
      setTimeout(() => d.remove(), 3500);
    }
    function updateHeaderLivePill() {
      const m = DB.liveMatches.demo;
      const st = computeStats(m.balls, m, m.innings);
      document.getElementById('headerLivePillText').textContent = `${st.batTeam} ${st.runs}/${st.wickets} (${st.overs})`;
    }
    function renderAll() {
      renderMatchesGrid();
      renderNewsGrid();
      if (currentView === 'match') renderMatchCentre();
      updateHeaderLivePill();
      updateAuthUI();
      updateAiHeaderUI();
    }

    if (typeof document !== 'undefined' && typeof window !== 'undefined') {
      // Keyboard Escape closes modals
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          closeAIKeyModal(); closeAuthModal(); closePreviewModal(); closeNewsModal(); closeMoreSheet();
        }
      });

      // Offline detector
      window.addEventListener('offline', () => document.getElementById('networkOfflineBanner').classList.remove('hidden'));
      window.addEventListener('online', () => document.getElementById('networkOfflineBanner').classList.add('hidden'));

      // ==================== BOOT ====================
      window.addEventListener('DOMContentLoaded', () => {
        renderAll();
        scheduleNextSimTick();
        setInterval(updateCountdownUI, 1000);
        setInterval(updateChatQuota, 1000);
        if (!navigator.onLine) document.getElementById('networkOfflineBanner').classList.remove('hidden');
      });
    }