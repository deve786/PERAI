import type { MedicineForm } from '../schema';

export interface CatalogMedicine {
  /** Brand / trade name as commonly printed. */
  brand: string;
  generic: string;
  /** Typical strength of this brand (may be empty). */
  strength: string;
  form: MedicineForm;
}

/**
 * Common Indian brand → generic names, used ONLY for autocomplete and spelling hints.
 * Also gives the usual strength for a suggested medicine (to be checked); it never gives a dose schedule. Format per line: brand|generic|strength|form
 * (form codes: t tablet, c capsule, s syrup, i injection, d drops, o ointment, h inhaler, x sachet, z other)
 */
const RAW = `
Dolo 650|Paracetamol|650 mg|t
Dolo 500|Paracetamol|500 mg|t
Crocin|Paracetamol|500 mg|t
Crocin Advance|Paracetamol|500 mg|t
Calpol 500|Paracetamol|500 mg|t
Calpol 650|Paracetamol|650 mg|t
Metacin|Paracetamol|500 mg|t
Pacimol 650|Paracetamol|650 mg|t
P-650|Paracetamol|650 mg|t
Dolo 250|Paracetamol|250 mg/5 ml|s
Calpol Syrup|Paracetamol|120 mg/5 ml|s
Combiflam|Ibuprofen + Paracetamol|400 mg + 325 mg|t
Brufen 400|Ibuprofen|400 mg|t
Brufen 600|Ibuprofen|600 mg|t
Ibugesic Plus|Ibuprofen + Paracetamol|400 mg + 325 mg|t
Ibugesic Plus Suspension|Ibuprofen + Paracetamol|100 mg + 162.5 mg/5 ml|s
Voveran 50|Diclofenac|50 mg|t
Voveran SR 100|Diclofenac|100 mg|t
Voveran Emulgel|Diclofenac|1%|o
Voltaren Gel|Diclofenac|1%|o
Dynapar|Diclofenac|50 mg|t
Zerodol-P|Aceclofenac + Paracetamol|100 mg + 325 mg|t
Zerodol SP|Aceclofenac + Paracetamol + Serratiopeptidase|100 mg + 325 mg + 15 mg|t
Hifenac-P|Aceclofenac + Paracetamol|100 mg + 325 mg|t
Aceclo Plus|Aceclofenac + Paracetamol|100 mg + 500 mg|t
Nise|Nimesulide|100 mg|t
Nimulid|Nimesulide|100 mg|t
Nimesulide|Nimesulide|100 mg|t
Naproxen|Naproxen|250 mg|t
Naprosyn|Naproxen|250 mg|t
Etoricoxib|Etoricoxib|90 mg|t
Nucoxia 90|Etoricoxib|90 mg|t
Arcoxia 90|Etoricoxib|90 mg|t
Etody 60|Etoricoxib|60 mg|t
Ultracet|Tramadol + Paracetamol|37.5 mg + 325 mg|t
Tramazac|Tramadol|50 mg|c
Contramal|Tramadol|50 mg|c
Moov|Diclofenac|topical|o
Volini|Diclofenac|topical gel|o
Iodex|Methyl salicylate|topical|o
Zytee|Choline salicylate|topical gel|o
Pan 40|Pantoprazole|40 mg|t
Pan D|Pantoprazole + Domperidone|40 mg + 30 mg|c
Pantocid 40|Pantoprazole|40 mg|t
Pantocid DSR|Pantoprazole + Domperidone|40 mg + 30 mg|c
Pantop 40|Pantoprazole|40 mg|t
Pantodac 40|Pantoprazole|40 mg|t
Nexpro 40|Esomeprazole|40 mg|t
Nexpro RD|Esomeprazole + Domperidone|40 mg + 30 mg|c
Razo 20|Rabeprazole|20 mg|t
Razo D|Rabeprazole + Domperidone|20 mg + 30 mg|c
Rabeloc 20|Rabeprazole|20 mg|t
Rabeloc D|Rabeprazole + Domperidone|20 mg + 30 mg|c
Omez|Omeprazole|20 mg|c
Omez D|Omeprazole + Domperidone|20 mg + 10 mg|c
Ocid 20|Omeprazole|20 mg|c
Lansoprazole|Lansoprazole|30 mg|c
Lanzol 30|Lansoprazole|30 mg|c
Ranitidine|Ranitidine|150 mg|t
Rantac 150|Ranitidine|150 mg|t
Zinetac 150|Ranitidine|150 mg|t
Famocid 20|Famotidine|20 mg|t
Digene|Antacid (Magnesium + Aluminium hydroxide)||t
Gelusil|Antacid (Magnesium + Aluminium hydroxide)||t
Gelusil MPS|Antacid + Simethicone||s
Mucaine Gel|Oxetacaine + Antacid||s
Digene Gel|Antacid + Simethicone||s
Eno|Sodium bicarbonate + Citric acid||x
Sucrafil O|Sucralfate + Oxetacaine||s
Sucral|Sucralfate|1 g|t
Domstal|Domperidone|10 mg|t
Domperidone|Domperidone|10 mg|t
Vomistop|Domperidone|10 mg|t
Ondem 4|Ondansetron|4 mg|t
Ondem 8|Ondansetron|8 mg|t
Emeset 4|Ondansetron|4 mg|t
Vomikind|Ondansetron|4 mg|t
Perinorm|Metoclopramide|10 mg|t
Reglan|Metoclopramide|10 mg|t
Avomine|Promethazine|25 mg|t
Stemetil|Prochlorperazine|5 mg|t
Vertin 8|Betahistine|8 mg|t
Vertin 16|Betahistine|16 mg|t
Betavert|Betahistine|16 mg|t
Cinnarizine|Cinnarizine|25 mg|t
Stugeron|Cinnarizine|25 mg|t
Vertigon|Cinnarizine + Dimenhydrinate||t
Cyclopam|Dicyclomine + Paracetamol|20 mg + 500 mg|t
Meftal Spas|Mefenamic acid + Dicyclomine|250 mg + 10 mg|t
Meftal P|Mefenamic acid + Paracetamol|100 mg/5 ml|s
Drotin|Drotaverine|40 mg|t
Drotin DS|Drotaverine|80 mg|t
Spasmonil|Drotaverine|40 mg|t
Buscopan|Hyoscine butylbromide|10 mg|t
Colospa|Mebeverine|135 mg|t
Colimex|Mebeverine|135 mg|t
Duphalac|Lactulose|10 g/15 ml|s
Cremaffin|Liquid paraffin + Milk of magnesia||s
Cremaffin Plus|Liquid paraffin + Milk of magnesia + Sodium picosulfate||s
Dulcolax|Bisacodyl|5 mg|t
Isabgol|Psyllium husk||x
Looz|Lactitol||x
Gasex|Ayurvedic digestive||t
Pudin Hara|Mint extract||c
Eldoper|Loperamide|2 mg|c
Imodium|Loperamide|2 mg|c
Norflox TZ|Norfloxacin + Tinidazole|400 mg + 600 mg|t
Oflox OZ|Ofloxacin + Ornidazole|200 mg + 500 mg|t
Ofloxacin|Ofloxacin|200 mg|t
Zenflox OZ|Ofloxacin + Ornidazole|200 mg + 500 mg|t
Electral|ORS|21.8 g|x
ORS|Oral rehydration salts||x
Enterogermina|Bacillus clausii||z
Sporlac|Lactobacillus||t
Econorm|Saccharomyces boulardii||c
Vizylac|Lactobacillus||c
Bifilac|Probiotic||c
Udiliv 300|Ursodeoxycholic acid|300 mg|t
Udiliv 150|Ursodeoxycholic acid|150 mg|t
Liv 52|Herbal liver tonic||t
Liv 52 Syrup|Herbal liver tonic||s
Mox 500|Amoxicillin|500 mg|c
Mox 250|Amoxicillin|250 mg|c
Novamox 500|Amoxicillin|500 mg|c
Amoxil|Amoxicillin|500 mg|c
Augmentin 625|Amoxicillin + Clavulanic acid|500 mg + 125 mg|t
Augmentin 375|Amoxicillin + Clavulanic acid|250 mg + 125 mg|t
Augmentin Duo|Amoxicillin + Clavulanic acid|400 mg + 57 mg/5 ml|s
Clavam 625|Amoxicillin + Clavulanic acid|500 mg + 125 mg|t
Moxikind-CV 625|Amoxicillin + Clavulanic acid|500 mg + 125 mg|t
Megapen|Ampicillin||i
Azithral 500|Azithromycin|500 mg|t
Azithral 250|Azithromycin|250 mg|t
Azee 500|Azithromycin|500 mg|t
Azee 250|Azithromycin|250 mg|t
Zithromax|Azithromycin|500 mg|t
Azithromycin|Azithromycin|500 mg|t
Cifran 500|Ciprofloxacin|500 mg|t
Ciplox 500|Ciprofloxacin|500 mg|t
Ciplox TZ|Ciprofloxacin + Tinidazole|500 mg + 600 mg|t
Cifran CT|Ciprofloxacin + Tinidazole|500 mg + 600 mg|t
Levoflox 500|Levofloxacin|500 mg|t
Levoflox 750|Levofloxacin|750 mg|t
Tavanic 500|Levofloxacin|500 mg|t
Loxof 500|Levofloxacin|500 mg|t
Oflox 200|Ofloxacin|200 mg|t
Moxifloxacin|Moxifloxacin|400 mg|t
Avelox|Moxifloxacin|400 mg|t
Taxim-O 200|Cefixime|200 mg|t
Taxim-O 100|Cefixime|100 mg|t
Zifi 200|Cefixime|200 mg|t
Cefix 200|Cefixime|200 mg|t
Mahacef 200|Cefixime|200 mg|t
Cefpodoxime|Cefpodoxime|200 mg|t
Cepodem 200|Cefpodoxime|200 mg|t
Doxy 1|Doxycycline + Lactic acid bacillus|100 mg|c
Doxycycline|Doxycycline|100 mg|c
Doxt-SL|Doxycycline|100 mg|c
Cefuroxime|Cefuroxime|500 mg|t
Ceftum 500|Cefuroxime|500 mg|t
Zinetac|Cefuroxime|500 mg|t
Cephalexin|Cephalexin|500 mg|c
Sporidex 500|Cephalexin|500 mg|c
Phexin 500|Cephalexin|500 mg|c
Cefadroxil|Cefadroxil|500 mg|t
Droxyl 500|Cefadroxil|500 mg|t
Metrogyl 400|Metronidazole|400 mg|t
Flagyl 400|Metronidazole|400 mg|t
Metrogyl DG|Metronidazole|1%|o
Tinidazole|Tinidazole|500 mg|t
Tiniba|Tinidazole|500 mg|t
Ornidazole|Ornidazole|500 mg|t
Orni|Ornidazole|500 mg|t
Nitrofurantoin|Nitrofurantoin|100 mg|c
Niftran|Nitrofurantoin|100 mg|c
Fosfomycin|Fosfomycin|3 g|x
Monurol|Fosfomycin|3 g|x
Septran DS|Co-trimoxazole|800 mg + 160 mg|t
Bactrim DS|Co-trimoxazole|800 mg + 160 mg|t
Clindamycin|Clindamycin|300 mg|c
Dalacin C|Clindamycin|300 mg|c
Cleocin|Clindamycin|300 mg|c
Linezolid|Linezolid|600 mg|t
Lizolid 600|Linezolid|600 mg|t
Ceftriaxone|Ceftriaxone|1 g|i
Monocef 1 g|Ceftriaxone|1 g|i
Cefotaxime|Cefotaxime|1 g|i
Taxim 1 g|Cefotaxime|1 g|i
Gentamicin|Gentamicin|80 mg|i
Amikacin|Amikacin|500 mg|i
Fluconazole|Fluconazole|150 mg|t
Forcan 150|Fluconazole|150 mg|t
Zocon 150|Fluconazole|150 mg|t
Itraconazole|Itraconazole|100 mg|c
Candid|Clotrimazole|1%|o
Candid B|Clotrimazole + Beclomethasone||o
Candid-V|Clotrimazole|vaginal|z
Clotrimazole|Clotrimazole|1%|o
Terbinafine|Terbinafine|250 mg|t
Lamisil|Terbinafine|250 mg|t
Ketoconazole|Ketoconazole|2%|o
Nizral|Ketoconazole|2%|z
Acyclovir|Acyclovir|400 mg|t
Zovirax|Acyclovir|400 mg|t
Valacyclovir|Valacyclovir|500 mg|t
Oseltamivir|Oseltamivir|75 mg|c
Fabiflu|Favipiravir|200 mg|t
Albendazole|Albendazole|400 mg|t
Zentel 400|Albendazole|400 mg|t
Mebendazole|Mebendazole|100 mg|t
Ivermectin|Ivermectin|12 mg|t
Ivermec|Ivermectin|12 mg|t
Cetzine|Cetirizine|10 mg|t
Okacet|Cetirizine|10 mg|t
Cetirizine|Cetirizine|10 mg|t
Alerid|Cetirizine|10 mg|t
Alerid Syrup|Cetirizine|5 mg/5 ml|s
Levocet|Levocetirizine|5 mg|t
Levocetirizine|Levocetirizine|5 mg|t
Xyzal|Levocetirizine|5 mg|t
Teczine|Levocetirizine|5 mg|t
Allegra 120|Fexofenadine|120 mg|t
Allegra 180|Fexofenadine|180 mg|t
Fexova 120|Fexofenadine|120 mg|t
Montair LC|Montelukast + Levocetirizine|10 mg + 5 mg|t
Montek LC|Montelukast + Levocetirizine|10 mg + 5 mg|t
Montair 10|Montelukast|10 mg|t
Montek 10|Montelukast|10 mg|t
Singulair|Montelukast|10 mg|t
Montair Syrup|Montelukast|4 mg/5 ml|s
Avil 25|Pheniramine|25 mg|t
Avil|Pheniramine|22.75 mg/ml|i
Atarax|Hydroxyzine|10 mg|t
Cpm|Chlorpheniramine|4 mg|t
Sinarest|Paracetamol + Phenylephrine + Chlorpheniramine||t
Sinarest New|Paracetamol + Phenylephrine + Chlorpheniramine||t
Vicks Action 500|Paracetamol + Phenylephrine + Caffeine||t
Dolo Cold|Paracetamol + Phenylephrine + Chlorpheniramine||t
D Cold Total|Paracetamol + Phenylephrine + Chlorpheniramine||t
Cheston Cold|Paracetamol + Phenylephrine + Cetirizine||t
Wikoryl|Paracetamol + Phenylephrine + Chlorpheniramine||t
Alex|Dextromethorphan + Phenylephrine + Chlorpheniramine||s
Benadryl|Diphenhydramine||s
Benadryl Cough|Diphenhydramine + Ammonium chloride||s
Corex-D|Chlorpheniramine + Dextromethorphan||s
Corex DX|Dextromethorphan + Chlorpheniramine||s
Grilinctus|Dextromethorphan + Phenylephrine||s
Grilinctus BM|Bromhexine + Terbutaline + Guaiphenesin||s
Ascoril LS|Levosalbutamol + Bromhexine + Guaifenesin||s
Ascoril D|Dextromethorphan + Chlorpheniramine + Phenylephrine||s
Ascoril C|Codeine + Chlorpheniramine||s
Ascoril Expectorant|Terbutaline + Bromhexine + Guaifenesin||s
Mucinac 600|Acetylcysteine|600 mg|t
Mucolite|Ambroxol + Terbutaline + Guaifenesin||s
Ambrodil|Ambroxol|30 mg|t
Ambrodil-S|Ambroxol + Salbutamol||s
Solvin|Bromhexine|8 mg|t
Tusq-D|Dextromethorphan + Chlorpheniramine + Phenylephrine||s
Dextromethorphan|Dextromethorphan||s
Honitus|Herbal cough syrup||s
Tixylix|Pholcodine + Pseudoephedrine||s
Otrivin|Xylometazoline|0.1%|d
Nasivion|Oxymetazoline|0.05%|d
Otrivin Baby|Xylometazoline|0.05%|d
Nasoclear|Saline nasal drops||d
Sterimar|Sea water nasal spray||d
Budecort 200|Budesonide|200 mcg|h
Budecort Respules|Budesonide|0.5 mg|z
Asthalin|Salbutamol|100 mcg|h
Asthalin Respules|Salbutamol|2.5 mg|z
Asthalin 2|Salbutamol|2 mg|t
Ventolin|Salbutamol|100 mcg|h
Levolin|Levosalbutamol|50 mcg|h
Levolin Respules|Levosalbutamol|0.63 mg|z
Duolin|Levosalbutamol + Ipratropium||h
Duolin Respules|Levosalbutamol + Ipratropium||z
Ipravent|Ipratropium|20 mcg|h
Foracort 200|Formoterol + Budesonide|6 mcg + 200 mcg|h
Foracort 400|Formoterol + Budesonide|6 mcg + 400 mcg|h
Seroflo 250|Salmeterol + Fluticasone|25 mcg + 250 mcg|h
Seroflo 125|Salmeterol + Fluticasone|25 mcg + 125 mcg|h
Symbicort|Budesonide + Formoterol||h
Tiova 18|Tiotropium|18 mcg|h
Deriphyllin|Etofylline + Theophylline||t
Deriphyllin Retard 150|Etofylline + Theophylline|150 mg|t
Theo-Asthalin|Theophylline + Salbutamol||t
Defcort 6|Deflazacort|6 mg|t
Defcort 12|Deflazacort|12 mg|t
Wysolone 10|Prednisolone|10 mg|t
Wysolone 5|Prednisolone|5 mg|t
Omnacortil 10|Prednisolone|10 mg|t
Medrol 8|Methylprednisolone|8 mg|t
Medrol 16|Methylprednisolone|16 mg|t
Dexona|Dexamethasone|0.5 mg|t
Dexamethasone|Dexamethasone|4 mg|i
Decadron|Dexamethasone|0.5 mg|t
Hydrocortisone|Hydrocortisone|100 mg|i
Betnesol|Betamethasone|0.5 mg|t
Metformin 500|Metformin|500 mg|t
Glycomet 500|Metformin|500 mg|t
Glycomet 850|Metformin|850 mg|t
Glycomet SR 500|Metformin SR|500 mg|t
Glycomet GP 1|Metformin + Glimepiride|500 mg + 1 mg|t
Glycomet GP 2|Metformin + Glimepiride|500 mg + 2 mg|t
Glycomet-GP 1|Metformin + Glimepiride|500 mg + 1 mg|t
Glucophage 500|Metformin|500 mg|t
Obimet 500|Metformin|500 mg|t
Gluconorm G1|Metformin + Glimepiride|500 mg + 1 mg|t
Gluconorm G2|Metformin + Glimepiride|500 mg + 2 mg|t
Amaryl 1|Glimepiride|1 mg|t
Amaryl 2|Glimepiride|2 mg|t
Amaryl M1|Glimepiride + Metformin|1 mg + 500 mg|t
Amaryl M2|Glimepiride + Metformin|2 mg + 500 mg|t
Glimestar 1|Glimepiride|1 mg|t
Glimestar 2|Glimepiride|2 mg|t
Glimestar M1|Glimepiride + Metformin|1 mg + 500 mg|t
Glimestar M2|Glimepiride + Metformin|2 mg + 500 mg|t
Glimy M2|Glimepiride + Metformin|2 mg + 500 mg|t
Glynase|Glipizide|5 mg|t
Glipizide|Glipizide|5 mg|t
Daonil|Glibenclamide|5 mg|t
Euglucon|Glibenclamide|5 mg|t
Diamicron MR 60|Gliclazide MR|60 mg|t
Diamicron 80|Gliclazide|80 mg|t
Reclimet|Gliclazide + Metformin||t
Januvia 100|Sitagliptin|100 mg|t
Januvia 50|Sitagliptin|50 mg|t
Janumet 50/500|Sitagliptin + Metformin|50 mg + 500 mg|t
Zita 50|Sitagliptin|50 mg|t
Zita-Met 50/500|Sitagliptin + Metformin|50 mg + 500 mg|t
Istavel 50|Sitagliptin|50 mg|t
Galvus 50|Vildagliptin|50 mg|t
Galvus Met 50/500|Vildagliptin + Metformin|50 mg + 500 mg|t
Jalra 50|Vildagliptin|50 mg|t
Jalra M 50/500|Vildagliptin + Metformin|50 mg + 500 mg|t
Vysov|Vildagliptin||t
Trajenta 5|Linagliptin|5 mg|t
Tradjenta|Linagliptin|5 mg|t
Jentadueto|Linagliptin + Metformin||t
Onglyza 5|Saxagliptin|5 mg|t
Teneligliptin|Teneligliptin|20 mg|t
Tenepure|Teneligliptin|20 mg|t
Ziten|Teneligliptin|20 mg|t
Tenglyn|Teneligliptin|20 mg|t
Forxiga 10|Dapagliflozin|10 mg|t
Forxiga 5|Dapagliflozin|5 mg|t
Oxra 10|Dapagliflozin|10 mg|t
Jardiance 10|Empagliflozin|10 mg|t
Jardiance 25|Empagliflozin|25 mg|t
Invokana|Canagliflozin|100 mg|t
Pioglitazone|Pioglitazone|15 mg|t
Pioz 15|Pioglitazone|15 mg|t
Piopod|Pioglitazone|15 mg|t
Acarbose|Acarbose|50 mg|t
Glucobay 50|Acarbose|50 mg|t
Voglibose|Voglibose|0.3 mg|t
Volix 0.3|Voglibose|0.3 mg|t
Lantus|Insulin glargine|100 IU/ml|i
Basalog|Insulin glargine|100 IU/ml|i
Tresiba|Insulin degludec|100 IU/ml|i
Levemir|Insulin detemir|100 IU/ml|i
Novorapid|Insulin aspart|100 IU/ml|i
Humalog|Insulin lispro|100 IU/ml|i
Humulin R|Human insulin (regular)|100 IU/ml|i
Humulin N|Human insulin (NPH)|100 IU/ml|i
Huminsulin 30/70|Human insulin (premix)|100 IU/ml|i
Mixtard 30|Human insulin (premix)|100 IU/ml|i
Insugen 30/70|Human insulin (premix)|100 IU/ml|i
Wosulin 30/70|Human insulin (premix)|100 IU/ml|i
Amlodipine|Amlodipine|5 mg|t
Amlong 5|Amlodipine|5 mg|t
Amlong 2.5|Amlodipine|2.5 mg|t
Amlip 5|Amlodipine|5 mg|t
Norvasc 5|Amlodipine|5 mg|t
Stamlo 5|Amlodipine|5 mg|t
Telma 40|Telmisartan|40 mg|t
Telma 20|Telmisartan|20 mg|t
Telma 80|Telmisartan|80 mg|t
Telma H|Telmisartan + Hydrochlorothiazide|40 mg + 12.5 mg|t
Telma AM|Telmisartan + Amlodipine|40 mg + 5 mg|t
Telmikind 40|Telmisartan|40 mg|t
Telmikind-AM|Telmisartan + Amlodipine|40 mg + 5 mg|t
Telmisartan|Telmisartan|40 mg|t
Losar 50|Losartan|50 mg|t
Losar 25|Losartan|25 mg|t
Losar H|Losartan + Hydrochlorothiazide|50 mg + 12.5 mg|t
Losacar 50|Losartan|50 mg|t
Repace 50|Losartan|50 mg|t
Repace H|Losartan + Hydrochlorothiazide|50 mg + 12.5 mg|t
Cozaar 50|Losartan|50 mg|t
Olmezest 20|Olmesartan|20 mg|t
Olmezest H|Olmesartan + Hydrochlorothiazide|20 mg + 12.5 mg|t
Olmesar 20|Olmesartan|20 mg|t
Olmesar-AM|Olmesartan + Amlodipine|20 mg + 5 mg|t
Olmy 20|Olmesartan|20 mg|t
Valsartan|Valsartan|80 mg|t
Diovan 80|Valsartan|80 mg|t
Valzaar 80|Valsartan|80 mg|t
Valent 80|Valsartan|80 mg|t
Irbesartan|Irbesartan|150 mg|t
Irovel 150|Irbesartan|150 mg|t
Cilacar 10|Cilnidipine|10 mg|t
Cilaheart 10|Cilnidipine|10 mg|t
Nicardia Retard 20|Nifedipine|20 mg|t
Depin Retard|Nifedipine|20 mg|t
Cardiopine|Nifedipine||t
Ramipril|Ramipril|2.5 mg|c
Cardace 2.5|Ramipril|2.5 mg|t
Cardace 5|Ramipril|5 mg|t
Ramace 2.5|Ramipril|2.5 mg|c
Ramistar 2.5|Ramipril|2.5 mg|t
Enalapril|Enalapril|5 mg|t
Envas 5|Enalapril|5 mg|t
Lisinopril|Lisinopril|5 mg|t
Listril 5|Lisinopril|5 mg|t
Metoprolol 25|Metoprolol|25 mg|t
Metolar 25|Metoprolol|25 mg|t
Metolar XR 50|Metoprolol XR|50 mg|t
Metolar 50|Metoprolol|50 mg|t
Betaloc 50|Metoprolol|50 mg|t
Revelol 50|Metoprolol|50 mg|t
Met XL 50|Metoprolol XL|50 mg|t
Met XL 25|Metoprolol XL|25 mg|t
Atenolol 50|Atenolol|50 mg|t
Aten 50|Atenolol|50 mg|t
Tenormin 50|Atenolol|50 mg|t
Bisoprolol|Bisoprolol|5 mg|t
Concor 5|Bisoprolol|5 mg|t
Concor 2.5|Bisoprolol|2.5 mg|t
Bisoheart 5|Bisoprolol|5 mg|t
Nebicard 5|Nebivolol|5 mg|t
Nebistar 5|Nebivolol|5 mg|t
Carvedilol|Carvedilol|6.25 mg|t
Carca 6.25|Carvedilol|6.25 mg|t
Cardivas 6.25|Carvedilol|6.25 mg|t
Propranolol|Propranolol|40 mg|t
Ciplar 40|Propranolol|40 mg|t
Inderal 40|Propranolol|40 mg|t
Inderal LA 40|Propranolol LA|40 mg|c
Lasix 40|Furosemide|40 mg|t
Lasix|Furosemide|20 mg/2 ml|i
Furosemide|Furosemide|40 mg|t
Aquazide|Hydrochlorothiazide|12.5 mg|t
Aldactone 25|Spironolactone|25 mg|t
Aldactone 50|Spironolactone|50 mg|t
Lasilactone|Furosemide + Spironolactone|20 mg + 50 mg|t
Chlorthalidone|Chlorthalidone|12.5 mg|t
Ctd 12.5|Chlorthalidone|12.5 mg|t
Torsemide|Torsemide|10 mg|t
Dytor 10|Torsemide|10 mg|t
Dytor Plus|Torsemide + Spironolactone||t
Clonidine|Clonidine|100 mcg|t
Arkamin|Clonidine|100 mcg|t
Prazosin|Prazosin|2.5 mg|t
Minipress XL 5|Prazosin XL|5 mg|t
Isosorbide mononitrate|Isosorbide mononitrate|20 mg|t
Monotrate 20|Isosorbide mononitrate|20 mg|t
Ismo 20|Isosorbide mononitrate|20 mg|t
Sorbitrate 5|Isosorbide dinitrate|5 mg|t
Nitrokind|Nitroglycerin|2.6 mg|t
Angispan|Nitroglycerin|2.5 mg|c
Sorbitrate|Isosorbide dinitrate|10 mg|t
Ranolazine|Ranolazine|500 mg|t
Ranozex 500|Ranolazine|500 mg|t
Trimetazidine|Trimetazidine|35 mg|t
Vastarel MR|Trimetazidine MR|35 mg|t
Digoxin|Digoxin|0.25 mg|t
Lanoxin|Digoxin|0.25 mg|t
Amiodarone|Amiodarone|200 mg|t
Cordarone|Amiodarone|200 mg|t
Atorva 10|Atorvastatin|10 mg|t
Atorva 20|Atorvastatin|20 mg|t
Atorva 40|Atorvastatin|40 mg|t
Lipitor 10|Atorvastatin|10 mg|t
Lipicure 10|Atorvastatin|10 mg|t
Storvas 10|Atorvastatin|10 mg|t
Storvas 20|Atorvastatin|20 mg|t
Tonact 10|Atorvastatin|10 mg|t
Tonact 20|Atorvastatin|20 mg|t
Atocor 10|Atorvastatin|10 mg|t
Atorlip 10|Atorvastatin|10 mg|t
Atorlip-F|Atorvastatin + Fenofibrate||t
Rosuvas 10|Rosuvastatin|10 mg|t
Rosuvas 20|Rosuvastatin|20 mg|t
Rozavel 10|Rosuvastatin|10 mg|t
Rosulip 10|Rosuvastatin|10 mg|t
Crestor 10|Rosuvastatin|10 mg|t
Novastat 10|Rosuvastatin|10 mg|t
Rosuvastatin|Rosuvastatin|10 mg|t
Simvastatin|Simvastatin|20 mg|t
Zocor 20|Simvastatin|20 mg|t
Pravastatin|Pravastatin|20 mg|t
Ezetimibe|Ezetimibe|10 mg|t
Ezedoc 10|Ezetimibe|10 mg|t
Fenofibrate|Fenofibrate|160 mg|t
Lipicard 160|Fenofibrate|160 mg|t
Fenolip|Fenofibrate|160 mg|t
Ecosprin 75|Aspirin|75 mg|t
Ecosprin 150|Aspirin|150 mg|t
Ecosprin AV 75|Aspirin + Atorvastatin|75 mg + 10 mg|c
Ecosprin AV 150|Aspirin + Atorvastatin|150 mg + 10 mg|c
Disprin|Aspirin|350 mg|t
Loprin 75|Aspirin|75 mg|t
Clopitab 75|Clopidogrel|75 mg|t
Clopilet 75|Clopidogrel|75 mg|t
Plavix 75|Clopidogrel|75 mg|t
Deplatt 75|Clopidogrel|75 mg|t
Deplatt A|Aspirin + Clopidogrel|75 mg + 75 mg|c
Clavix AS 75|Aspirin + Clopidogrel|75 mg + 75 mg|c
Brilinta 90|Ticagrelor|90 mg|t
Ticagrelor|Ticagrelor|90 mg|t
Prasugrel|Prasugrel|10 mg|t
Warfarin|Warfarin|5 mg|t
Warf 5|Warfarin|5 mg|t
Coumadin|Warfarin|5 mg|t
Acitrom 2|Acenocoumarol|2 mg|t
Acitrom 1|Acenocoumarol|1 mg|t
Xarelto 20|Rivaroxaban|20 mg|t
Xarelto 10|Rivaroxaban|10 mg|t
Eliquis 5|Apixaban|5 mg|t
Eliquis 2.5|Apixaban|2.5 mg|t
Clexane|Enoxaparin|40 mg|i
Thyronorm 25|Levothyroxine|25 mcg|t
Thyronorm 50|Levothyroxine|50 mcg|t
Thyronorm 75|Levothyroxine|75 mcg|t
Thyronorm 100|Levothyroxine|100 mcg|t
Eltroxin 50|Levothyroxine|50 mcg|t
Eltroxin 100|Levothyroxine|100 mcg|t
Thyrox 50|Levothyroxine|50 mcg|t
Thyrox 100|Levothyroxine|100 mcg|t
Levothyroxine|Levothyroxine|50 mcg|t
Neomercazole 5|Carbimazole|5 mg|t
Neo-Mercazole 10|Carbimazole|10 mg|t
Carbimazole|Carbimazole|5 mg|t
Alprax 0.25|Alprazolam|0.25 mg|t
Alprax 0.5|Alprazolam|0.5 mg|t
Restyl 0.25|Alprazolam|0.25 mg|t
Alprazolam|Alprazolam|0.25 mg|t
Clonotril 0.5|Clonazepam|0.5 mg|t
Rivotril 0.5|Clonazepam|0.5 mg|t
Lonazep 0.5|Clonazepam|0.5 mg|t
Ativan 1|Lorazepam|1 mg|t
Calmpose 5|Diazepam|5 mg|t
Valium 5|Diazepam|5 mg|t
Zolpidem|Zolpidem|10 mg|t
Nitrest 10|Nitrazepam|10 mg|t
Zolfresh 5|Zolpidem|5 mg|t
Melatonin|Melatonin|3 mg|t
Nexito 10|Escitalopram|10 mg|t
Nexito 5|Escitalopram|5 mg|t
Cipralex 10|Escitalopram|10 mg|t
Escitalopram|Escitalopram|10 mg|t
Stalopam 10|Escitalopram|10 mg|t
Daxid 25|Sertraline|25 mg|t
Daxid 50|Sertraline|50 mg|t
Serta 50|Sertraline|50 mg|t
Zoloft 50|Sertraline|50 mg|t
Sertraline|Sertraline|50 mg|t
Fludac 20|Fluoxetine|20 mg|c
Prozac 20|Fluoxetine|20 mg|c
Fluoxetine|Fluoxetine|20 mg|c
Paxidep 12.5|Paroxetine|12.5 mg|t
Paxil|Paroxetine|20 mg|t
Cymbalta 30|Duloxetine|30 mg|c
Duzela 30|Duloxetine|30 mg|c
Venlor XR 75|Venlafaxine XR|75 mg|c
Veniz XR 75|Venlafaxine XR|75 mg|t
Mirtaz 15|Mirtazapine|15 mg|t
Mirtazapine|Mirtazapine|15 mg|t
Amitriptyline|Amitriptyline|10 mg|t
Tryptomer 10|Amitriptyline|10 mg|t
Tryptomer 25|Amitriptyline|25 mg|t
Sizodon|Risperidone|2 mg|t
Risperdal|Risperidone|2 mg|t
Zyprexa 5|Olanzapine|5 mg|t
Oleanz 5|Olanzapine|5 mg|t
Oleanz 10|Olanzapine|10 mg|t
Olanzapine|Olanzapine|5 mg|t
Quetiapine|Quetiapine|25 mg|t
Qutipin 25|Quetiapine|25 mg|t
Seroquel 25|Quetiapine|25 mg|t
Aripiprazole|Aripiprazole|10 mg|t
Arip MT 10|Aripiprazole|10 mg|t
Lithium|Lithium carbonate|300 mg|t
Lithosun 300|Lithium carbonate|300 mg|t
Epilex 500|Sodium valproate|500 mg|t
Valparin 200|Sodium valproate|200 mg|t
Encorate 500|Sodium valproate|500 mg|t
Tegretol 200|Carbamazepine|200 mg|t
Mazetol 200|Carbamazepine|200 mg|t
Eptoin 100|Phenytoin|100 mg|t
Dilantin 100|Phenytoin|100 mg|c
Levipil 500|Levetiracetam|500 mg|t
Keppra 500|Levetiracetam|500 mg|t
Levera 500|Levetiracetam|500 mg|t
Lamitor 25|Lamotrigine|25 mg|t
Lamictal 25|Lamotrigine|25 mg|t
Topamax 25|Topiramate|25 mg|t
Oxetol 300|Oxcarbazepine|300 mg|t
Gabapentin|Gabapentin|300 mg|c
Gabapin 100|Gabapentin|100 mg|c
Gabapin 300|Gabapentin|300 mg|c
Gabapin NT|Gabapentin + Nortriptyline||t
Pregabalin|Pregabalin|75 mg|c
Lyrica 75|Pregabalin|75 mg|c
Pregalin 75|Pregabalin|75 mg|c
Pregeb 75|Pregabalin|75 mg|c
Pregabalin M 75|Pregabalin + Methylcobalamin|75 mg + 750 mcg|c
Nurokind-Gold|Methylcobalamin + Pregabalin||c
Nurokind LC|Levocarnitine + Methylcobalamin||t
Neurobion Forte|Vitamin B complex||t
Neurobion|Vitamin B1 + B6 + B12||t
Methylcobal|Methylcobalamin|500 mcg|t
Mecobalamin|Mecobalamin|500 mcg|t
Nurokind Plus|Methylcobalamin + Alpha lipoic acid||c
Wokvel|Methylcobalamin||t
Becosules|Vitamin B complex + Vitamin C||c
Becosules Z|Vitamin B complex + Zinc||c
Zincovit|Multivitamin + Zinc||t
Supradyn|Multivitamin||t
Revital H|Multivitamin||c
Limcee|Vitamin C|500 mg|t
Celin 500|Vitamin C|500 mg|t
Shelcal 500|Calcium carbonate + Vitamin D3|500 mg + 250 IU|t
Shelcal CT|Calcium citrate + Vitamin D3 + Magnesium||t
Calcimax|Calcium + Vitamin D3||t
Calcimax Forte|Calcium + Vitamin D3 + Vitamin K2||t
Calcirol|Cholecalciferol|60000 IU|x
Uprise-D3 60K|Cholecalciferol|60000 IU|c
D-Rise 60K|Cholecalciferol|60000 IU|c
Tayo|Cholecalciferol|60000 IU|c
Vitamin D3|Cholecalciferol|60000 IU|c
D3 Must|Cholecalciferol|60000 IU|c
Cipcal 500|Calcium carbonate + Vitamin D3|500 mg + 250 IU|t
Evion 400|Vitamin E|400 mg|c
Becosules Capsules|Vitamin B complex||c
Folvite|Folic acid|5 mg|t
Folic acid|Folic acid|5 mg|t
Autrin|Iron + Folic acid + Vitamin B12||c
Dexorange|Iron + Folic acid + Vitamin B12||s
Ferrous sulphate|Ferrous sulphate|200 mg|t
Orofer XT|Ferric carboxymaltose||t
Orofer S|Iron sucrose||i
Fefol|Iron + Folic acid||c
Livogen|Iron + Folic acid||t
Ferium XT|Iron (Ferrous ascorbate) + Folic acid||t
Feronia XT|Ferrous ascorbate + Folic acid||t
Tonoferon|Iron||s
Haem Up|Iron + Folic acid + Vitamin B12||s
Maxirich|Multivitamin + Multimineral||c
Omega 3|Omega-3 fatty acids|1000 mg|c
Maxepa|Omega-3 fatty acids|1000 mg|c
Seacod|Cod liver oil||c
Tamsulosin|Tamsulosin|0.4 mg|c
Urimax 0.4|Tamsulosin|0.4 mg|c
Veltam 0.4|Tamsulosin|0.4 mg|c
Flomax|Tamsulosin|0.4 mg|c
Dutas|Dutasteride|0.5 mg|c
Dutas T|Dutasteride + Tamsulosin|0.5 mg + 0.4 mg|c
Finast 5|Finasteride|5 mg|t
Silodosin|Silodosin|8 mg|c
Silofast 8|Silodosin|8 mg|c
Urispas|Flavoxate|200 mg|t
Tolterodine|Tolterodine|2 mg|t
Detrol|Tolterodine|2 mg|t
Solifenacin|Solifenacin|5 mg|t
Solifenacin 5|Solifenacin|5 mg|t
Cystone|Herbal (kidney stones)||t
Neeri|Herbal (kidney)||t
Alkasol|Disodium hydrogen citrate||s
Citralka|Potassium sodium hydrogen citrate||s
Cital|Disodium hydrogen citrate||s
Allopurinol|Allopurinol|100 mg|t
Zyloric 100|Allopurinol|100 mg|t
Zyloric 300|Allopurinol|300 mg|t
Febuxostat|Febuxostat|40 mg|t
Febugood 40|Febuxostat|40 mg|t
Uloric|Febuxostat|40 mg|t
Colchicine|Colchicine|0.5 mg|t
Zycolchin|Colchicine|0.5 mg|t
Colcrys|Colchicine|0.5 mg|t
Methotrexate|Methotrexate|7.5 mg|t
Folitrax 7.5|Methotrexate|7.5 mg|t
Hydroxychloroquine|Hydroxychloroquine|200 mg|t
HCQS 200|Hydroxychloroquine|200 mg|t
Hydroquin 200|Hydroxychloroquine|200 mg|t
Sulfasalazine|Sulfasalazine|500 mg|t
Salazar|Sulfasalazine|500 mg|t
Leflunomide|Leflunomide|10 mg|t
Lefra 10|Leflunomide|10 mg|t
Tofacitinib|Tofacitinib|5 mg|t
Xeljanz 5|Tofacitinib|5 mg|t
Chymoral Forte|Trypsin + Chymotrypsin||t
Serratiopeptidase|Serratiopeptidase|10 mg|t
Chymoral|Trypsin + Chymotrypsin||t
Flexon MR|Ibuprofen + Paracetamol + Chlorzoxazone||t
Myospaz|Thiocolchicoside + Aceclofenac||t
Myospaz Forte|Aceclofenac + Paracetamol + Chlorzoxazone||t
Thiocolchicoside|Thiocolchicoside|4 mg|t
Myoril 4|Thiocolchicoside|4 mg|c
Tizanidine|Tizanidine|2 mg|t
Tizan 2|Tizanidine|2 mg|t
Sirdalud|Tizanidine|2 mg|t
Baclofen|Baclofen|10 mg|t
Lioresal|Baclofen|10 mg|t
Chlorzoxazone|Chlorzoxazone|250 mg|t
Alendronate|Alendronate|70 mg|t
Fosamax|Alendronate|70 mg|t
Alendral 70|Alendronate|70 mg|t
Calcitriol|Calcitriol|0.25 mcg|c
Rocaltrol|Calcitriol|0.25 mcg|c
Sumatriptan|Sumatriptan|50 mg|t
Suminat|Sumatriptan|50 mg|t
Naprosyn + Sumatriptan|Naproxen + Sumatriptan||t
Flunarizine|Flunarizine|5 mg|t
Sibelium 5|Flunarizine|5 mg|t
Flunarin 10|Flunarizine|10 mg|t
Topiramate|Topiramate|25 mg|t
Vertigo-Heel|Homeopathic||t
Betadine|Povidone iodine|5%|o
Betadine Gargle|Povidone iodine|2%|s
Soframycin|Framycetin|1%|o
Neosporin|Neomycin + Bacitracin||o
Mupirocin|Mupirocin|2%|o
T-Bact|Mupirocin|2%|o
Fusidic acid|Fusidic acid|2%|o
Fucidin|Fusidic acid|2%|o
Quadriderm|Betamethasone + Gentamicin + Tolnaftate + Clioquinol||o
Betnovate|Betamethasone|0.1%|o
Betnovate-C|Betamethasone + Clioquinol||o
Betnovate-N|Betamethasone + Neomycin||o
Clobetasol|Clobetasol|0.05%|o
Tenovate|Clobetasol|0.05%|o
Dermovate|Clobetasol|0.05%|o
Panderm|Clobetasol + Neomycin + Miconazole||o
Panderm Plus|Clobetasol + Ofloxacin + Ornidazole + Terbinafine||o
Lulifin|Luliconazole|1%|o
Luliconazole|Luliconazole|1%|o
Sebifin|Terbinafine|1%|o
Itraconazole 100|Itraconazole|100 mg|c
Sporanox|Itraconazole|100 mg|c
Elocon|Mometasone|0.1%|o
Momate|Mometasone|0.1%|o
Eumosone|Mometasone + Salicylic acid||o
Salicylic acid|Salicylic acid|3%|o
Benzoyl peroxide|Benzoyl peroxide|2.5%|o
Persol|Benzoyl peroxide|5%|o
Clindac A|Clindamycin|1%|o
Clindac A Gel|Clindamycin|1%|o
Adapalene|Adapalene|0.1%|o
Differin|Adapalene|0.1%|o
Isotretinoin|Isotretinoin|20 mg|c
Tretinoin|Tretinoin|0.025%|o
Retino-A|Tretinoin|0.025%|o
Permethrin|Permethrin|5%|o
Scabiet|Permethrin|5%|o
Itch Guard|Antifungal cream||o
Calamine|Calamine lotion||o
Calosoft|Calamine lotion||o
Moisturex|Moisturizer||o
Cetaphil|Moisturizer||o
Soframycin Skin|Framycetin|1%|o
Candid Mouth Paint|Clotrimazole|1%|d
Cipladine|Povidone iodine|5%|o
Hexidine|Chlorhexidine|0.2%|s
Betadine Mouthwash|Povidone iodine|1%|s
Chlorhexidine|Chlorhexidine|0.2%|s
Hexigel|Chlorhexidine|1%|o
Dentogel|Choline salicylate|8.7%|o
Mebrocheck|Moxifloxacin eye drops|0.5%|d
Moxifloxacin eye drops|Moxifloxacin|0.5%|d
Vigamox|Moxifloxacin|0.5%|d
Moxicip|Moxifloxacin|0.5%|d
Ciprofloxacin eye drops|Ciprofloxacin|0.3%|d
Ciplox eye drops|Ciprofloxacin|0.3%|d
Tobramycin|Tobramycin|0.3%|d
Tobrex|Tobramycin|0.3%|d
Tobradex|Tobramycin + Dexamethasone||d
Dexamethasone eye drops|Dexamethasone|0.1%|d
Prednisolone eye drops|Prednisolone|1%|d
Pred Forte|Prednisolone|1%|d
Refresh Tears|Carboxymethylcellulose|0.5%|d
Tearsnaturale|Hypromellose||d
Optive|Carboxymethylcellulose||d
Systane|Polyethylene glycol + Propylene glycol||d
Genteal|Hypromellose||d
Latanoprost|Latanoprost|0.005%|d
Xalatan|Latanoprost|0.005%|d
Timolol|Timolol|0.5%|d
Timoptol|Timolol|0.5%|d
Brimonidine|Brimonidine|0.2%|d
Alphagan|Brimonidine|0.2%|d
Dorzolamide|Dorzolamide|2%|d
Cosopt|Dorzolamide + Timolol||d
Olopatadine|Olopatadine|0.1%|d
Patanol|Olopatadine|0.1%|d
Ofloxacin ear drops|Ofloxacin|0.3%|d
Otogesic|Ear drops||d
Waxol|Ear wax softener||d
Candibiotic|Clotrimazole + Beclomethasone + Lignocaine + Chloramphenicol||d
Ciplox-D|Ciprofloxacin + Dexamethasone||d
Soframycin eye drops|Framycetin|0.5%|d
Vitamin A|Vitamin A|50000 IU|c
Prenatal DHA|Folic acid + DHA||c
Folinext|Folic acid + Vitamin B12||t
Duphaston|Dydrogesterone|10 mg|t
Susten 200|Progesterone|200 mg|c
Primolut N|Norethisterone|5 mg|t
Regestrone|Norethisterone|5 mg|t
Meprate|Medroxyprogesterone|10 mg|t
Deviry|Medroxyprogesterone|10 mg|t
Ovral L|Levonorgestrel + Ethinylestradiol||t
Unwanted-72|Levonorgestrel|1.5 mg|t
i-pill|Levonorgestrel|1.5 mg|t
Mala-D|Levonorgestrel + Ethinylestradiol||t
Clomiphene|Clomiphene citrate|50 mg|t
Fertyl 50|Clomiphene citrate|50 mg|t
Letrozole|Letrozole|2.5 mg|t
Letoval 2.5|Letrozole|2.5 mg|t
Tranexamic acid|Tranexamic acid|500 mg|t
Pause 500|Tranexamic acid|500 mg|t
Trapic MF|Tranexamic acid + Mefenamic acid||t
Evecare|Ayurvedic women health||c
Evecare Syrup|Ayurvedic women health||s
Shatavari|Herbal||c
Ashwagandha|Ashwagandha extract|500 mg|t
Himalaya Ashwagandha|Ashwagandha|250 mg|t
Chyawanprash|Ayurvedic tonic||z
Giloy|Giloy extract||t
Amrutarishta|Ayurvedic||s
Dashmularishta|Ayurvedic||s
Ashokarishta|Ayurvedic||s
Triphala|Triphala churna||t
Hajmola|Digestive tablet||t
Pudin Hara Pearls|Mint oil||c
Cyclopam Suspension|Dicyclomine + Simethicone||s
Colicaid|Simethicone||d
Digeplex|Digestive enzymes||s
Zymex|Digestive enzymes||s
Cremaffin Syrup|Liquid paraffin + Milk of magnesia||s
Polyethylene glycol|Polyethylene glycol|17 g|x
Cremaffin Fresh|Lactulose||s
Tablet|Unspecified tablet||t
Capsule|Unspecified capsule||c
Syrup|Unspecified syrup||s
Injection|Unspecified injection||i
`;

const FORM: Record<string, MedicineForm> = {
  t: 'tablet',
  c: 'capsule',
  s: 'syrup',
  i: 'injection',
  d: 'drops',
  o: 'ointment',
  h: 'inhaler',
  x: 'sachet',
  z: 'other',
};

export const MEDICINE_CATALOG: CatalogMedicine[] = RAW.split('\n')
  .map((l) => l.trim())
  .filter(Boolean)
  .map((line) => {
    const [brand, generic, strength, f] = line.split('|');
    return { brand, generic, strength: strength ?? '', form: FORM[f ?? 'z'] ?? 'other' };
  })
  .filter(
    (m) =>
      m.brand !== 'Tablet' &&
      m.brand !== 'Capsule' &&
      m.brand !== 'Syrup' &&
      m.brand !== 'Injection',
  );

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const BY_NAME = new Map<string, CatalogMedicine>();
for (const m of MEDICINE_CATALOG) if (!BY_NAME.has(norm(m.brand))) BY_NAME.set(norm(m.brand), m);

/** Exact (punctuation/case-insensitive) match of a written medicine name, or null. */
export function findMedicine(name: string): CatalogMedicine | null {
  return BY_NAME.get(norm(name)) ?? null;
}

/** Prefix/substring autocomplete over brand and generic names; brand-prefix matches first. */
export function searchMedicines(query: string, limit = 8): CatalogMedicine[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const starts: CatalogMedicine[] = [];
  const contains: CatalogMedicine[] = [];
  for (const m of MEDICINE_CATALOG) {
    const b = norm(m.brand);
    if (b.startsWith(q)) starts.push(m);
    else if (b.includes(q) || norm(m.generic).includes(q)) contains.push(m);
  }
  return [...starts, ...contains].slice(0, limit);
}
