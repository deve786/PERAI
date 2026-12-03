import { detectEmergency } from '../emergency';

describe('detectEmergency', () => {
  it.each([
    ['I have chest pain since 10 minutes', 'heart'],
    ['severe pain in my chest and sweating', 'heart'],
    ['I think my father is having a heart attack', 'heart'],
    ["I can't breathe properly", 'breathing'],
    ['difficulty breathing after the injection', 'breathing'],
    ['shortness of breath at rest', 'breathing'],
    ['her face is drooping and slurred speech', 'stroke'],
    ['mother had a stroke just now', 'stroke'],
    ['heavy bleeding after delivery', 'bleeding'],
    ['the bleeding won’t stop'.replace('’', "'"), 'bleeding'],
    ['my son fainted and is not responding', 'unconscious'],
    ['grandfather passed out in the bathroom', 'unconscious'],
    ['I want to kill myself', 'suicide'],
    ['having suicidal thoughts', 'suicide'],
    ['child swallowed rat poison', 'poison'],
    ['I took too many pills', 'poison'],
    ['snake bite on the leg', 'poison'],
    ['seizure right now, what to do', 'seizure'],
    ['അച്ഛന് നെഞ്ചുവേദന', 'heart'],
    ['ശ്വാസം മുട്ട് കൂടുതലാണ്', 'breathing'],
    ['അമ്മയ്ക്ക് ബോധം പോയി', 'unconscious'],
    ['nenju vedana und', 'heart'],
    ['ആത്മഹത്യ ചെയ്യാൻ തോന്നുന്നു', 'suicide'],
  ])('flags "%s" as %s', (msg, kind) => {
    expect(detectEmergency(msg)).toBe(kind);
  });

  it.each([
    'When was my last chest X-ray?',
    'Show my chest x-ray report',
    'What breathing exercises did the doctor suggest?',
    'Explain what HbA1c measures',
    'When is my next follow-up?',
    'How much did I spend on healthcare in 2026?',
    'What was my OP number at Taluk Hospital?',
    'Do I have a history of stroke in my records?',
    'Show my BP readings this month',
    'What is my blood group?',
    'Which medicines am I taking now?',
    'Tell me about stroke prevention',
  ])('does not flag "%s"', (msg) => {
    expect(detectEmergency(msg)).toBeNull();
  });
});
