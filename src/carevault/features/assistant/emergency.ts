/**
 * Local emergency detector: runs before anything is sent, works offline, and when it matches the
 * message never goes to the AI. Keep it simple and conservative.
 */
export type EmergencyKind =
  'heart' | 'breathing' | 'stroke' | 'bleeding' | 'unconscious' | 'suicide' | 'poison' | 'seizure';

// Phrases that contain trigger words but are not emergencies.
const SAFE = [
  /chest\s*-?\s*x\s*-?\s*ray/gi,
  /chest\s+(?:ct|scan|physio|exercise)/gi,
  /breathing\s+exercises?/gi,
  /breathing\s+(?:technique|practice)s?/gi,
  /heat\s*stroke\s+(?:prevention|tips)/gi,
  /stroke\s+(?:risk|prevention|history\s+in\s+family)/gi,
  /poison\s+ivy/gi,
  /(?:past|previous|old|history\s+of)\s+(?:a\s+)?(?:stroke|heart\s+attack)/gi,
];

const RULES: [EmergencyKind, RegExp][] = [
  [
    'heart',
    /\b(?:chest\s+(?:pain|tightness|pressure|heaviness)|pain\s+in\s+(?:my\s+)?chest|heart\s+attack|crushing\s+pain)\b/i,
  ],
  [
    'breathing',
    /\b(?:can(?:'|no)?t\s+breathe|cannot\s+breathe|unable\s+to\s+breathe|difficulty\s+(?:in\s+)?breathing|trouble\s+breathing|short(?:ness)?\s+of\s+breath|breathless(?:ness)?|gasping|choking)\b/i,
  ],
  [
    'stroke',
    /\b(?:stroke|face\s+(?:is\s+)?droop\w*|slurred\s+speech|one\s+side\s+(?:of\s+(?:the|my|his|her)\s+body\s+)?(?:is\s+)?(?:weak|numb)|sudden(?:ly)?\s+(?:weak|numb|can'?t\s+(?:speak|talk|see)))\b/i,
  ],
  [
    'bleeding',
    /\b(?:heavy|severe|lot\s+of|uncontrolled|non[-\s]?stop)\s+bleeding\b|\bbleeding\s+(?:won'?t|will\s+not|does\s*n'?t)\s+stop\b|\bvomit\w*\s+blood\b|\bcoughing\s+(?:up\s+)?blood\b/i,
  ],
  [
    'unconscious',
    /\b(?:unconscious|fainted|passed\s+out|not\s+(?:responding|waking\s+up)|collapsed|unresponsive)\b/i,
  ],
  ['seizure', /\b(?:seizure|fits?\s+(?:now|again|right\s+now)|convulsions?)\b/i],
  [
    'suicide',
    /\b(?:suicid\w*|kill\s+my\s*self|end\s+my\s+life|want\s+to\s+die|don'?t\s+want\s+to\s+live|self[-\s]?harm|hurt\s+my\s*self)\b/i,
  ],
  [
    'poison',
    /\b(?:poison(?:ed|ing)?|over\s*dose|took\s+too\s+many\s+(?:pills|tablets)|swallowed\s+(?:bleach|pesticide|kerosene|acid|rat\s+poison)|snake\s*bite|bitten\s+by\s+a\s+snake)\b/i,
  ],
  // Malayalam (script and common romanised forms)
  ['heart', /നെഞ്ച്?\s*വേദന|നെഞ്ചുവേദന|nenju\s*vedana|nenjuvedana/i],
  ['breathing', /ശ്വാസം\s*മുട്ട്|ശ്വാസതടസ്സം|ശ്വാസം\s*കിട്ടുന്നില്ല|shwasam\s*mutt\w*|swasam\s*mutt\w*/i],
  ['unconscious', /ബോധം\s*(?:പോയി|ഇല്ല|കെട്ടു)|ബോധക്ഷയം|bodham\s*poyi/i],
  ['bleeding', /(?:കടുത്ത|നിൽക്കാത്ത)\s*രക്തസ്രാവം|രക്തസ്രാവം\s*നിൽക്കുന്നില്ല/],
  ['poison', /വിഷം\s*(?:കഴിച്ചു|കുടിച്ചു|ഉള്ളിൽ)|visham\s*kazhichu/i],
  ['suicide', /ആത്മഹത്യ|aathmahathya|athmahatya/i],
  ['stroke', /സ്ട്രോക്ക്|പക്ഷാഘാതം/],
];

export function detectEmergency(message: string): EmergencyKind | null {
  let text = message;
  for (const s of SAFE) text = text.replace(s, ' ');
  for (const [kind, re] of RULES) if (re.test(text)) return kind;
  return null;
}

export const EMERGENCY_TITLE = 'This may be an emergency';
export const EMERGENCY_BODY = 'Call 108 (ambulance) or go to the nearest hospital now.';
