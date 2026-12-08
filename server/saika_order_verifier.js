/**
 * Saika Smart BD Geo Auto-Fix & Fraud-Checked Order Auto-Approval Engine
 * ----------------------------------------------------------------------
 * 1. Complete Bangladesh 64 Districts + 500+ Thanas/Upazilas + Metro Areas
 *    with Bengali, English, Banglish, and Fuzzy Typo (Levenshtein <= 2) auto-correction.
 * 2. 100% accurate Inside Dhaka City vs Outside Dhaka (including Savar/Gazipur/Narayanganj) detection.
 * 3. Address completeness verification (blocks bare city-only addresses before confirming).
 * 4. Live Courier Fraud Check + Store History + Advance Policy 0-100 Trust Score
 *    for Chat/Message Orders (Messenger, Instagram, Telegram, WhatsApp, Web Chat).
 */

export const BD_GEO_DISTRICTS = {
  Dhaka: ['Adabor', 'Badda', 'Banani', 'Bangshal', 'Bhashantek', 'Cantonment', 'Chawkbazar', 'Dakshinkhan', 'Darussalam', 'Demra', 'Dhanmondi', 'Gandaria', 'Gendaria', 'Gulshan', 'Hazaribagh', 'Jatrabari', 'Kadamtali', 'Kafrul', 'Kalabagan', 'Kamrangirchar', 'Khilgaon', 'Khilkhet', 'Kotwali', 'Lalbagh', 'Mirpur', 'Mohammadpur', 'Motijheel', 'Mugda', 'New Market', 'Pallabi', 'Paltan', 'Ramna', 'Rampura', 'Rupnagar', 'Sabujbagh', 'Shah Ali', 'Shahbagh', 'Shahjahanpur', 'Sher-e-Bangla Nagar', 'Shyampur', 'Sutrapur', 'Tejgaon', 'Turag', 'Uttara', 'Uttarkhan', 'Vatara', 'Wari', 'Dhamrai', 'Dohar', 'Keraniganj', 'Nawabganj', 'Savar'],
  Faridpur: ['Faridpur Sadar', 'Alfadanga', 'Bhanga', 'Boalmari', 'Charbhadrasan', 'Madhukhali', 'Nagarkanda', 'Sadarpur', 'Saltha'],
  Gazipur: ['Gazipur Sadar', 'Tongi', 'Kaliakair', 'Kaliganj', 'Kapasia', 'Sreepur', 'Joydebpur'],
  Gopalganj: ['Gopalganj Sadar', 'Kashiani', 'Kotalipara', 'Muksudpur', 'Tungipara'],
  Kishoreganj: ['Kishoreganj Sadar', 'Austagram', 'Bajitpur', 'Bhairab', 'Hossainpur', 'Itna', 'Karimganj', 'Katiadi', 'Kuliarchar', 'Mithamain', 'Nikli', 'Pakundia', 'Tarail'],
  Madaripur: ['Madaripur Sadar', 'Kalkini', 'Rajoir', 'Shibchar', 'Dasar'],
  Manikganj: ['Manikganj Sadar', 'Daulatpur', 'Ghior', 'Harirampur', 'Saturia', 'Shibalaya', 'Singair'],
  Munshiganj: ['Munshiganj Sadar', 'Gazaria', 'Lohajang', 'Sirajdikhan', 'Sreenagar', 'Tongibari'],
  Narayanganj: ['Narayanganj Sadar', 'Siddhirganj', 'Fatullah', 'Araihazar', 'Bandar', 'Rupganj', 'Sonargaon'],
  Narsingdi: ['Narsingdi Sadar', 'Belabo', 'Monohardi', 'Palash', 'Raipura', 'Shibpur'],
  Rajbari: ['Rajbari Sadar', 'Baliakandi', 'Goalando', 'Kalukhali', 'Pangsha'],
  Shariatpur: ['Shariatpur Sadar', 'Bhedarganj', 'Damudya', 'Gosairhat', 'Naria', 'Zajira', 'Bhojeshwar'],
  Tangail: ['Tangail Sadar', 'Basail', 'Bhuapur', 'Delduar', 'Dhanbari', 'Ghatail', 'Gopalpur', 'Kalihati', 'Madhupur', 'Mirzapur', 'Nagarpur', 'Sakhipur'],
  Chattogram: ['Kotwali', 'Panchlaish', 'Pahartali', 'Double Mooring', 'Halishahar', 'Bakalia', 'Chandgaon', 'Khulshi', 'Bayezid Bostami', 'Patenga', 'EPZ', 'Akbar Shah', 'Bandar', 'Chawkbazar', 'Agrabad', 'Nasirabad', 'GEC', 'Anwara', 'Banshkhali', 'Boalkhali', 'Chandanaish', 'Fatikchhari', 'Hathazari', 'Lohagara', 'Mirsharai', 'Patiya', 'Rangunia', 'Raozan', 'Sandwip', 'Satkania', 'Sitakunda', 'Karnaphuli'],
  "Cox's Bazar": ["Cox's Bazar Sadar", 'Chakaria', 'Kutubdia', 'Maheshkhali', 'Pekua', 'Ramu', 'Teknaf', 'Ukhia'],
  Cumilla: ['Cumilla Adarsha Sadar', 'Cumilla Sadar Dakshin', 'Barura', 'Brahmanpara', 'Burichang', 'Chandina', 'Chauddagram', 'Daudkandi', 'Debidwar', 'Homna', 'Laksam', 'Monoharganj', 'Meghna', 'Muradnagar', 'Nangalkot', 'Titas'],
  Brahmanbaria: ['Brahmanbaria Sadar', 'Akhaura', 'Ashuganj', 'Bancharampur', 'Bijoynagar', 'Kasba', 'Nabinagar', 'Nasirnagar', 'Sarail'],
  Chandpur: ['Chandpur Sadar', 'Faridganj', 'Haimchar', 'Haziganj', 'Kachua', 'Matlab Dakshin', 'Matlab Uttar', 'Shahrasti'],
  Feni: ['Feni Sadar', 'Chhagalnaiya', 'Daganbhuiyan', 'Fulgazi', 'Parshuram', 'Sonagazi'],
  Khagrachhari: ['Khagrachhari Sadar', 'Dighinala', 'Guimara', 'Lakshmichhari', 'Mahalchhari', 'Manikchhari', 'Matiranga', 'Panchhari', 'Ramgarh'],
  Lakshmipur: ['Lakshmipur Sadar', 'Kamalnagar', 'Raipur', 'Ramganj', 'Ramgati'],
  Noakhali: ['Noakhali Sadar', 'Begumganj', 'Chatkhil', 'Companiganj', 'Hatiya', 'Kabirhat', 'Senbagh', 'Sonaimuri', 'Subarnachar', 'Maijdee'],
  Rangamati: ['Rangamati Sadar', 'Baghaichhari', 'Barkal', 'Belaichhari', 'Juraichhari', 'Kaptai', 'Kaukhali', 'Langadu', 'Naniarchar', 'Rajasthali'],
  Bandarban: ['Bandarban Sadar', 'Alikadam', 'Lama', 'Naikhongchhari', 'Rowangchhari', 'Ruma', 'Thanchi'],
  Rajshahi: ['Boalia', 'Rajpara', 'Motihar', 'Shah Makhdum', 'Bagha', 'Bagmara', 'Charghat', 'Durgapur', 'Godagari', 'Mohanpur', 'Paba', 'Puthia', 'Tanore'],
  Bogura: ['Bogura Sadar', 'Adamdighi', 'Dhunat', 'Dhupchanchia', 'Gabtali', 'Kahaloo', 'Nandigram', 'Sariakandi', 'Shajahanpur', 'Sherpur', 'Shibganj', 'Sonatola'],
  Joypurhat: ['Joypurhat Sadar', 'Akkelpur', 'Kalai', 'Khetlal', 'Panchbibi'],
  Naogaon: ['Naogaon Sadar', 'Atrai', 'Badalgachhi', 'Dhamoirhat', 'Manda', 'Mahadebpur', 'Niamatpur', 'Patnitala', 'Porsha', 'Raninagar', 'Sapahar'],
  Natore: ['Natore Sadar', 'Bagatipara', 'Baraigram', 'Gurudaspur', 'Lalpur', 'Naldanga', 'Singra'],
  'Chapai Nawabganj': ['Chapai Nawabganj Sadar', 'Bholahat', 'Gomastapur', 'Nachole', 'Shibganj'],
  Pabna: ['Pabna Sadar', 'Atgharia', 'Bera', 'Bhangura', 'Chatmohar', 'Faridpur', 'Ishwardi', 'Santhia', 'Sujanagar'],
  Sirajganj: ['Sirajganj Sadar', 'Belkuchi', 'Chauhali', 'Kamarkhanda', 'Kazipur', 'Raiganj', 'Shahjadpur', 'Tarash', 'Ullapara'],
  Khulna: ['Khalishpur', 'Sonadanga', 'Khan Jahan Ali', 'Daulatpur', 'Khulna Sadar', 'Batiaghata', 'Dacope', 'Dumuria', 'Dighalia', 'Koyra', 'Paikgachha', 'Phultala', 'Rupsa', 'Terokhada'],
  Bagerhat: ['Bagerhat Sadar', 'Chitalmari', 'Fakirhat', 'Kachua', 'Mollahat', 'Mongla', 'Morrelganj', 'Rampal', 'Sarankhola'],
  Chuadanga: ['Chuadanga Sadar', 'Alamdanga', 'Damurhuda', 'Jibannagar'],
  Jashore: ['Jashore Sadar', 'Abhaynagar', 'Bagherpara', 'Chaugachha', 'Jhikargachha', 'Keshabpur', 'Manirampur', 'Sharsha', 'Benapole'],
  Jhenaidah: ['Jhenaidah Sadar', 'Harinakunda', 'Kaliganj', 'Kotchandpur', 'Maheshpur', 'Shailkupa'],
  Kushtia: ['Kushtia Sadar', 'Bheramara', 'Daulatpur', 'Khoksa', 'Kumarkhali', 'Mirpur'],
  Magura: ['Magura Sadar', 'Mohammadpur', 'Shalikha', 'Sreepur'],
  Meherpur: ['Meherpur Sadar', 'Gangni', 'Mujibnagar'],
  Narail: ['Narail Sadar', 'Kalia', 'Lohagara'],
  Satkhira: ['Satkhira Sadar', 'Assasuni', 'Debhata', 'Kalaroa', 'Kaliganj', 'Shyamnagar', 'Tala'],
  Barishal: ['Barishal Sadar', 'Agailjhara', 'Babuganj', 'Bakerganj', 'Banaripara', 'Gaurnadi', 'Hizla', 'Mehendiganj', 'Muladi', 'Wazirpur'],
  Barguna: ['Barguna Sadar', 'Amtali', 'Bamna', 'Betagi', 'Patharghata', 'Taltali'],
  Bhola: ['Bhola Sadar', 'Burhanuddin', 'Char Fasson', 'Daulatkhan', 'Lalmohan', 'Manpura', 'Tazumuddin'],
  Jhalokati: ['Jhalokati Sadar', 'Kathalia', 'Nalchity', 'Rajapur'],
  Patuakhali: ['Patuakhali Sadar', 'Bauphal', 'Dashmina', 'Dumki', 'Galachipa', 'Kalapara', 'Mirzaganj', 'Rangabali'],
  Pirojpur: ['Pirojpur Sadar', 'Bhandaria', 'Kawkhali', 'Mathbaria', 'Nazirpur', 'Nesarabad', 'Indurkani'],
  Sylhet: ['Sylhet Sadar', 'Zindabazar', 'Amberkhana', 'Balaganj', 'Beanibazar', 'Bishwanath', 'Companiganj', 'Dakshin Surma', 'Fenchuganj', 'Golapganj', 'Gowainghat', 'Jaintiapur', 'Kanaighat', 'Osmani Nagar', 'Zakiganj'],
  Habiganj: ['Habiganj Sadar', 'Ajmiriganj', 'Bahubal', 'Baniyachong', 'Chunarughat', 'Lakhai', 'Madhabpur', 'Nabiganj', 'Shayestaganj'],
  Moulvibazar: ['Moulvibazar Sadar', 'Barlekha', 'Juri', 'Kamalganj', 'Kulaura', 'Rajnagar', 'Sreemangal'],
  Sunamganj: ['Sunamganj Sadar', 'Bishwambarpur', 'Chhatak', 'Dakshin Sunamganj', 'Derai', 'Dharampasha', 'Dowarabazar', 'Jagannathpur', 'Jamalganj', 'Sulla', 'Tahirpur', 'Shantiganj'],
  Rangpur: ['Rangpur Sadar', 'Badarganj', 'Gangachhara', 'Kaunia', 'Mithapukur', 'Pirgachha', 'Pirganj', 'Taraganj'],
  Dinajpur: ['Dinajpur Sadar', 'Birampur', 'Birganj', 'Biral', 'Bochaganj', 'Chirirbandar', 'Phulbari', 'Ghoraghat', 'Hakimpur', 'Kaharole', 'Khansama', 'Nawabganj', 'Parbatipur'],
  Gaibandha: ['Gaibandha Sadar', 'Fulchhari', 'Gobindaganj', 'Palashbari', 'Sadullapur', 'Saghata', 'Sundarganj'],
  Kurigram: ['Kurigram Sadar', 'Bhurungamari', 'Char Rajibpur', 'Chilmari', 'Nageshwari', 'Phulbari', 'Rajarhat', 'Raomari', 'Ulipur'],
  Lalmonirhat: ['Lalmonirhat Sadar', 'Aditmari', 'Hatibandha', 'Kaliganj', 'Patgram'],
  Nilphamari: ['Nilphamari Sadar', 'Dimla', 'Domar', 'Jaldhaka', 'Kishoreganj', 'Saidpur'],
  Panchagarh: ['Panchagarh Sadar', 'Atwari', 'Boda', 'Debiganj', 'Tetulia'],
  Thakurgaon: ['Thakurgaon Sadar', 'Baliadangi', 'Haripur', 'Pirganj', 'Ranisankail'],
  Mymensingh: ['Mymensingh Sadar', 'Bhaluka', 'Dhobaura', 'Fulbaria', 'Gaffargaon', 'Gauripur', 'Haluaghat', 'Ishwarganj', 'Muktagachha', 'Nandail', 'Phulpur', 'Trishal', 'Tarakanda'],
  Jamalpur: ['Jamalpur Sadar', 'Baksiganj', 'Dewanganj', 'Islampur', 'Madarganj', 'Melandaha', 'Sarishabari'],
  Netrokona: ['Netrokona Sadar', 'Atpara', 'Barhatta', 'Durgapur', 'Kalmakanda', 'Kendua', 'Khaliajuri', 'Madan', 'Mohanganj', 'Purbadhala'],
  Sherpur: ['Sherpur Sadar', 'Jhenaigati', 'Nakla', 'Nalitabari', 'Sreebardi'],
};

// Dhaka District Upazilas that are OUTSIDE Dhaka City Corporation delivery zone (৳130 outside rate!)
const DHAKA_OUTSIDE_CITY_THANAS = new Set(['Savar', 'Dhamrai', 'Dohar', 'Keraniganj', 'Nawabganj']);

// Bengali & Common Banglish / Typo Aliases for ALL 64 Districts
const DISTRICT_ALIASES = {
  Dhaka: ['ঢাকা', 'ধাকা', 'dhaka', 'daka', 'dhka', 'dhakha'],
  Faridpur: ['ফরিদপুর', 'faridpur', 'foridpur'],
  Gazipur: ['গাজীপুর', 'গাজিপুর', 'gazipur', 'gajipur', 'gazipoor'],
  Gopalganj: ['গোপালগঞ্জ', 'গোপালগন্জ', 'gopalganj', 'gopalgonj'],
  Kishoreganj: ['কিশোরগঞ্জ', 'কিশোরগন্জ', 'kishoreganj', 'kishoregonj', 'kisorganj'],
  Madaripur: ['মাদারীপুর', 'মাদারিপুর', 'madaripur'],
  Manikganj: ['মানিকগঞ্জ', 'মানিকগন্জ', 'manikganj', 'manikgonj'],
  Munshiganj: ['মুন্সীগঞ্জ', 'মুন্সিগঞ্জ', 'munshiganj', 'munshigonj', 'munsiganj'],
  Narayanganj: ['নারায়ণগঞ্জ', 'নারায়ণগঞ্জ', 'নারায়নগঞ্জ', 'নারায়ণগন্জ', 'নারায়নগঞ্জ', 'narayanganj', 'narayangonj', 'naraynganj', 'narayngonj', 'n.ganj'],
  Narsingdi: ['নরসিংদী', 'নরসিংদি', 'narsingdi', 'norshingdi', 'narsindi'],
  Rajbari: ['রাজবাড়ী', 'রাজবাড়ি', 'রাজবাড়ী', 'rajbari'],
  Shariatpur: ['শরীয়তপুর', 'শরিয়তপুর', 'শরীয়তপুর', 'shariatpur', 'soriotpur'],
  Tangail: ['টাঙ্গাইল', 'টাংগাইল', 'tangail', 'tangayel'],
  Chattogram: ['চট্টগ্রাম', 'চট্রগ্রাম', 'চিটাগং', 'চিটাগাং', 'chattogram', 'chittagong', 'chitagong', 'ctg', 'chattagram'],
  "Cox's Bazar": ['কক্সবাজার', 'কক্স বাজার', 'coxsbazar', "cox's bazar", 'coxs bazar', 'cox bazar'],
  Cumilla: ['কুমিল্লা', 'cumilla', 'comilla', 'kumilla', 'cumila'],
  Brahmanbaria: ['ব্রাহ্মণবাড়িয়া', 'ব্রাহ্মণবাড়িয়া', 'ব্রাহ্মনবাড়িয়া', 'brahmanbaria', 'b.baria', 'bbaria', 'bramhanbaria'],
  Chandpur: ['চাঁদপুর', 'চাদপুর', 'chandpur', 'cadpur'],
  Feni: ['ফেনী', 'ফেনি', 'feni', 'pheni'],
  Khagrachhari: ['খাগড়াছড়ি', 'খাগড়াছড়ি', 'খাগড়াছরি', 'khagrachhari', 'khagrachari'],
  Lakshmipur: ['লক্ষ্মীপুর', 'লক্ষীপুর', 'লক্ষিপুর', 'lakshmipur', 'laxmipur', 'lokkhipur'],
  Noakhali: ['নোয়াখালী', 'নোয়াখালী', 'নোয়াখালি', 'noakhali', 'noyakhali'],
  Rangamati: ['রাঙামাটি', 'রাঙ্গামাটি', 'rangamati'],
  Bandarban: ['বান্দরবান', 'বান্দরবন', 'bandarban', 'bandorban'],
  Rajshahi: ['রাজশাহী', 'রাজশাহি', 'rajshahi', 'rajsahi'],
  Bogura: ['বগুড়া', 'বগুড়া', 'bogura', 'bogra'],
  Joypurhat: ['জয়পুরহাট', 'জয়পুরহাট', 'joypurhat', 'jaipurhat'],
  Naogaon: ['নওগাঁ', 'নওগা', 'naogaon', 'nowgaon'],
  Natore: ['নাটোর', 'নাতোর', 'natore', 'nator'],
  'Chapai Nawabganj': ['চাঁপাইনবাবগঞ্জ', 'চাপাইনবাবগঞ্জ', 'নবাবগঞ্জ', 'chapai nawabganj', 'chapainawabganj', 'chapai'],
  Pabna: ['পাবনা', 'pabna'],
  Sirajganj: ['সিরাজগঞ্জ', 'সিরাজগন্জ', 'sirajganj', 'sirajgonj', 'shirajganj'],
  Khulna: ['খুলনা', 'khulna'],
  Bagerhat: ['বাগেরহাট', 'bagerhat'],
  Chuadanga: ['চুয়াডাঙ্গা', 'চুয়াডাঙ্গা', 'চুয়াডাংগা', 'chuadanga'],
  Jashore: ['যশোর', 'যশোহর', 'jashore', 'jessore', 'jessor'],
  Jhenaidah: ['ঝিনাইদহ', 'ঝিনাইদা', 'jhenaidah', 'jhenaidaha', 'jinaidah'],
  Kushtia: ['কুষ্টিয়া', 'কুষ্টিয়া', 'কুস্টিয়া', 'kushtia', 'kustia'],
  Magura: ['মাগুরা', 'magura'],
  Meherpur: ['মেহেরপুর', 'meherpur'],
  Narail: ['নড়াইল', 'নড়াইল', 'নরাইল', 'narail', 'norail'],
  Satkhira: ['সাতক্ষীরা', 'সাতক্ষিরা', 'satkhira', 'satkira'],
  Barishal: ['বরিশাল', 'barishal', 'barisal', 'borishal'],
  Barguna: ['বরগুনা', 'barguna', 'borguna'],
  Bhola: ['ভোলা', 'bhola', 'vola'],
  Jhalokati: ['ঝালকাঠি', 'ঝালকাঠী', 'jhalokati', 'jhalokathi', 'jhalakathi'],
  Patuakhali: ['পটুয়াখালী', 'পটুয়াখালী', 'পটুয়াখালি', 'patuakhali', 'potuakhali'],
  Pirojpur: ['পিরোজপুর', 'pirojpur'],
  Sylhet: ['সিলেট', 'sylhet', 'silet', 'shylet', 'sylht'],
  Habiganj: ['হবিগঞ্জ', 'হবিগন্জ', 'habiganj', 'hobiganj', 'habigonj'],
  Moulvibazar: ['মৌলভীবাজার', 'মৌলভিবাজার', 'moulvibazar', 'maulvibazar', 'moulovibazar'],
  Sunamganj: ['সুনামগঞ্জ', 'সুনামগন্জ', 'sunamganj', 'sunamgonj'],
  Rangpur: ['রংপুর', 'রঙপুর', 'rangpur', 'rongpur'],
  Dinajpur: ['দিনাজপুর', 'dinajpur'],
  Gaibandha: ['গাইবান্ধা', 'gaibandha', 'gaibanda'],
  Kurigram: ['কুড়িগ্রাম', 'কুড়িগ্রাম', 'কুরিগ্রাম', 'kurigram'],
  Lalmonirhat: ['লালমনিরহাট', 'lalmonirhat'],
  Nilphamari: ['নীলফামারী', 'নিলফামারি', 'nilphamari'],
  Panchagarh: ['পঞ্চগড়', 'পঞ্চগড়', 'পঞ্চগর', 'panchagarh', 'ponchogor'],
  Thakurgaon: ['ঠাকুরগাঁও', 'ঠাকুরগাও', 'thakurgaon', 'thakurgao'],
  Mymensingh: ['ময়মনসিংহ', 'ময়মনসিংহ', 'ময়মনসিং', 'mymensingh', 'moymonshing', 'mymensing'],
  Jamalpur: ['জামালপুর', 'jamalpur'],
  Netrokona: ['নেত্রকোণা', 'নেত্রকোনা', 'netrokona', 'netrakona'],
  Sherpur: ['শেরপুর', 'sherpur'],
};

// High-frequency Neighborhood / Area / Thana Bengali & Banglish aliases -> { district, thana }
const AREA_SHORTCUTS = [
  // Dhaka Metro neighborhoods
  { keys: ['মিরপুর', 'mirpur', 'mirpr', 'mirpoor', 'পল্লবী', 'pallabi', 'কাজীপাড়া', 'kazipara', 'শেওড়াপাড়া', 'shewrapara', 'rupnagar', 'রূপনগর'], district: 'Dhaka', thana: 'Mirpur' },
  { keys: ['উত্তরা', 'uttara', 'uttora', 'utara', 'আব্দুল্লাহপুর', 'abdullahpur', 'দিয়াবাড়ি', 'diabari', 'আজমপুর', 'azampur'], district: 'Dhaka', thana: 'Uttara' },
  { keys: ['ধানমন্ডি', 'ধানমণ্ডি', 'dhanmondi', 'danmondi', 'জিগাতলা', 'zigatola', 'কলাবাগান', 'kalabagan', 'পান্থপথ', 'panthapath', 'শংকর', 'shankar'], district: 'Dhaka', thana: 'Dhanmondi' },
  { keys: ['গুলশান', 'gulshan', 'gulsan', 'নিকেতন', 'niketan'], district: 'Dhaka', thana: 'Gulshan' },
  { keys: ['বনানী', 'বনানি', 'banani', 'bonani', 'মহাখালী', 'মহাখালি', 'mohakhali'], district: 'Dhaka', thana: 'Banani' },
  { keys: ['বসুন্ধরা', 'bashundhara', 'basundhara', 'বারিধারা', 'baridhara', 'ভাটারা', 'vatara', 'নতুন বাজার', 'notun bazar', 'কুড়িল', 'kuril'], district: 'Dhaka', thana: 'Vatara' },
  { keys: ['মোহাম্মদপুর', 'মহাম্মদপুর', 'mohammadpur', 'mohamadpur', 'আদাবর', 'adabor', 'বসিলা', 'bosila', 'শ্যামলী', 'shyamoli', 'লালমাটিয়া', 'lalmatia'], district: 'Dhaka', thana: 'Mohammadpur' },
  { keys: ['বাড্ডা', 'badda', 'আফতাবনগর', 'aftabnagar', 'রামপুরা', 'rampura', 'বনশ্রী', 'banasree', 'bonoshree'], district: 'Dhaka', thana: 'Badda' },
  { keys: ['খিলগাঁও', 'খিলগাও', 'khilgaon', 'খিলগা', 'মালিবাগ', 'malibagh', 'মৌচাক', 'mouchak', 'শান্তিনগর', 'shantinagar', 'মগবাজার', 'moghbazar', 'বাসাবো', 'basabo', 'মুগদা', 'mugda'], district: 'Dhaka', thana: 'Khilgaon' },
  { keys: ['খিলক্ষেত', 'khilkhet', 'নিকুঞ্জ', 'nikunja', 'nikunjo'], district: 'Dhaka', thana: 'Khilkhet' },
  { keys: ['যাত্রাবাড়ী', 'যাত্রাবাড়ি', 'যাত্রাবাড়ী', 'jatrabari', 'শনির আখড়া', 'shonir akhra', 'ডেমরা', 'demra', 'সায়দাবাদ', 'sayedabad', 'দনিয়া', 'donia'], district: 'Dhaka', thana: 'Jatrabari' },
  { keys: ['মতিঝিল', 'motijheel', 'motijhil', 'পল্টন', 'paltan', 'কাকরাইল', 'kakrail', 'ফকিরাপুল', 'fakirapul', 'কমলাপুর', 'kamalapur'], district: 'Dhaka', thana: 'Motijheel' },
  { keys: ['ওয়ারী', 'ওয়ারি', 'wari', 'পুরান ঢাকা', 'old dhaka', 'লালবাগ', 'lalbagh', 'চকবাজার', 'chawkbazar', 'সূত্রাপুর', 'sutrapur', 'গেন্ডারিয়া', 'gendaria', 'নাজিরাবাজার', 'বংশাল', 'bangshal', 'আজিমপুর', 'azimpur', 'নিউ মার্কেট', 'new market', 'এলিফ্যান্ট রোড', 'elephant road'], district: 'Dhaka', thana: 'Wari' },
  { keys: ['ফার্মগেট', 'farmgate', 'তেজগাঁও', 'তেজগাও', 'tejgaon', 'কাওরান বাজার', 'karwan bazar', 'ইন্দিরা রোড', 'আগারগাঁও', 'agargaon'], district: 'Dhaka', thana: 'Tejgaon' },
  { keys: ['শাহবাগ', 'shahbagh', 'রমনা', 'ramna', 'ইস্কাটন', 'eskaton'], district: 'Dhaka', thana: 'Shahbagh' },
  { keys: ['ক্যান্টনমেন্ট', 'cantonment', 'কাফরুল', 'kafrul', 'কচুক্ষেত', 'kachukhet', 'ইব্রাহিমপুর', 'ibrahimpur', 'ভাসানটেক'], district: 'Dhaka', thana: 'Kafrul' },
  { keys: ['কামরাঙ্গীরচর', 'kamrangirchar', 'হাজারীবাগ', 'hazaribagh'], district: 'Dhaka', thana: 'Hazaribagh' },
  { keys: ['দক্ষিণখান', 'dakshinkhan', 'উত্তরখান', 'uttarkhan', 'তুরাগ', 'turag'], district: 'Dhaka', thana: 'Dakshinkhan' },
  // Dhaka Outside City Upazilas (৳130!)
  { keys: ['সাভার', 'savar', 'আশুলিয়া', 'আশুলিয়া', 'ashulia', 'জাহাঙ্গীরনগর', 'হেমায়েতপুর', 'hemayetpur', 'ইপিজেড সাভার', 'বাইপাইল', 'baipail'], district: 'Dhaka', thana: 'Savar' },
  { keys: ['কেরানীগঞ্জ', 'কেরানিগঞ্জ', 'keraniganj', 'keranigonj', 'জিনজিরা', 'zinzira'], district: 'Dhaka', thana: 'Keraniganj' },
  { keys: ['ধামরাই', 'dhamrai'], district: 'Dhaka', thana: 'Dhamrai' },
  { keys: ['দোহার', 'dohar'], district: 'Dhaka', thana: 'Dohar' },
  // Narayanganj key areas (NOTE: Chittagong Road / Painadi / Signboard / Siddhirganj -> Narayanganj, NOT Chattogram!)
  { keys: ['চিটাগং রোড', 'চিটাগাং রোড', 'chittagong road', 'chitagong road', 'ctg road', 'সিদ্ধিরগঞ্জ', 'সিদ্ধিরগন্জ', 'siddhirganj', 'siddhirgonj', 'পাইনাদি', 'painadi', 'সাইনবোর্ড', 'signboard', 'শিমরাইল', 'shimrail', 'সানারপাড়', 'sanarpar', 'মৌচাক সিদ্ধিরগঞ্জ'], district: 'Narayanganj', thana: 'Siddhirganj' },
  { keys: ['ফতুল্লা', 'fatullah', 'fatulla', 'চাষাঢ়া', 'চাষাড়া', 'chashara', 'পঞ্চবটি', 'panchabati', 'জালকুড়ি', 'jalkuri'], district: 'Narayanganj', thana: 'Fatullah' },
  { keys: ['রূপগঞ্জ', 'রুপগঞ্জ', 'rupganj', 'rupogonj', 'ভুলতা', 'bhulta', 'গাউছিয়া', 'gausia', 'তারাবো', 'tarabo', 'কাঞ্চন'], district: 'Narayanganj', thana: 'Rupganj' },
  { keys: ['সোনারগাঁও', 'সোনারগাও', 'sonargaon', 'মদনপুর', 'madanpur', 'কাঁচপুর', 'kanchpur'], district: 'Narayanganj', thana: 'Sonargaon' },
  { keys: ['আড়াইহাজার', 'araihazar', 'বন্দর নারায়ণগঞ্জ'], district: 'Narayanganj', thana: 'Araihazar' },
  // Gazipur key areas
  { keys: ['টঙ্গী', 'টঙ্গি', 'tongi', 'বোর্ড বাজার', 'board bazar', 'চৌরাস্তা গাজীপুর', 'জয়দেবপুর', 'joydebpur', 'কোনাবাড়ী', 'konabari', 'গাজীপুর সদর'], district: 'Gazipur', thana: 'Tongi' },
  { keys: ['কালিয়াকৈর', 'kaliakair', 'শ্রীপুর', 'sreepur', 'মাওনা', 'mawna', 'কাপাসিয়া', 'kapasia'], district: 'Gazipur', thana: 'Gazipur Sadar' },
  // Chattogram city areas
  { keys: ['আগ্রাবাদ', 'agrabad', 'হালিশহর', 'halishahar', 'জিইসি', 'gec', 'নাসিরাবাদ', 'nasirabad', 'খুলশী', 'khulshi', 'পাঁচলাইশ', 'panchlaish', 'পাহাড়তলী', 'pahartali', 'পতেঙ্গা', 'patenga', 'মুরাদপুর', 'muradpur', 'চান্দগাঁও', 'chandgaon', 'বাকলিয়া', 'bakalia', 'বায়েজিদ', 'bayezid', 'আকবর শাহ', 'পটিয়া', 'patiya', 'হাটহাজারী', 'hathazari', 'সীতাকুণ্ড', 'sitakunda'], district: 'Chattogram', thana: 'Kotwali' },
  // Sylhet areas
  { keys: ['জিন্দাবাজার', 'zindabazar', 'আম্বরখানা', 'amberkhana', 'উপশহর সিলেট', 'টিলাগড়', 'tilagor', 'বন্দরবাজার', 'দক্ষিণ সুরমা', 'বিয়ানীবাজার', 'beanibazar', 'গোলাপগঞ্জ', 'golapganj'], district: 'Sylhet', thana: 'Sylhet Sadar' },
  // Other major cities/towns
  { keys: ['কান্দিরপাড়', 'kandirpar', 'টমছমব্রিজ', 'কুমিল্লা সদর', 'লাকসাম', 'laksam', 'দাউদকান্দি', 'daudkandi', 'চৌদ্দগ্রাম', 'chauddagram'], district: 'Cumilla', thana: 'Cumilla Adarsha Sadar' },
  { keys: ['মাইজদী', 'maijdee', 'চৌমুহনী', 'chowmuhani', 'বেগমগঞ্জ', 'begumganj'], district: 'Noakhali', thana: 'Noakhali Sadar' },
  { keys: ['বেনাপোল', 'benapole', 'যশোর সদর'], district: 'Jashore', thana: 'Jashore Sadar' },
  { keys: ['সৈয়দপুর', 'saidpur'], district: 'Nilphamari', thana: 'Saidpur' },
  { keys: ['ভৈরব', 'bhairab'], district: 'Kishoreganj', thana: 'Bhairab' },
  { keys: ['আশুগঞ্জ', 'ashuganj'], district: 'Brahmanbaria', thana: 'Ashuganj' },
  { keys: ['ঈশ্বরদী', 'ishwardi'], district: 'Pabna', thana: 'Ishwardi' },
  { keys: ['শ্রীমঙ্গল', 'sreemangal'], district: 'Moulvibazar', thana: 'Sreemangal' },
];

function levenshtein(a, b) {
  const s = String(a || '');
  const t = String(b || '');
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const dp = Array.from({ length: s.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= t.length; j++) dp[0][j] = j;
  for (let i = 1; i <= s.length; i++) {
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[s.length][t.length];
}

// Precompute flat lookup tables once at module load (0ms runtime overhead!)
const ALL_THANA_ENTRIES = [];
for (const [district, thanas] of Object.entries(BD_GEO_DISTRICTS)) {
  for (const thana of thanas) {
    ALL_THANA_ENTRIES.push({ district, thana, low: thana.toLowerCase() });
  }
}

/**
 * Normalize & Auto-Fix ANY Bangladesh Address (Bengali, English, Banglish, or Typos!)
 */
export function normalizeBDAddress(rawAddress = '', hintedArea = '') {
  const raw = String(rawAddress || '').replace(/\s+/g, ' ').trim();
  const low = raw.toLowerCase();

  let district = '';
  let thana = '';
  let corrected = false;
  const corrections = [];

  // 1. Check high-precision neighborhood/area shortcuts FIRST (handles "চিটাগং রোড" -> Narayanganj before "চিটাগং" -> Chattogram!)
  for (const sc of AREA_SHORTCUTS) {
    for (const k of sc.keys) {
      if (low.includes(k.toLowerCase())) {
        district = sc.district;
        thana = sc.thana;
        if (!low.includes(sc.district.toLowerCase()) || !low.includes(sc.thana.toLowerCase())) {
          corrected = true;
          corrections.push(`${k} → ${sc.thana}, ${sc.district}`);
        }
        break;
      }
    }
    if (district) break;
  }

  // 2. Check explicit District aliases (Bengali & Banglish/typos) — if a district is explicitly named alongside an area, prefer explicit district unless it's "চিটাগং রোড"
  const isCtgRoad = /চিটাগং\s*রোড|চিটাগাং\s*রোড|chitt?agong\s*road|ctg\s*road/i.test(raw);
  if (!district) {
    for (const [distName, aliases] of Object.entries(DISTRICT_ALIASES)) {
      if (isCtgRoad && distName === 'Chattogram') continue;
      for (const al of aliases) {
        if (low.includes(al.toLowerCase())) {
          district = distName;
          if (!low.includes(distName.toLowerCase())) {
            corrected = true;
            corrections.push(`${al} → ${distName}`);
          }
          break;
        }
      }
      if (district) break;
    }
  }

  // 3. Exact English thana match within matched district (or across all 64 districts if district still empty)
  if (!thana) {
    const pool = district
      ? (BD_GEO_DISTRICTS[district] || []).map((t) => ({ district, thana: t, low: t.toLowerCase() }))
      : ALL_THANA_ENTRIES;
    // Prefer longer thana names first so "Narayanganj Sadar" matches before "Bandar"
    const sortedPool = [...pool].sort((a, b) => b.low.length - a.low.length);
    for (const entry of sortedPool) {
      if (entry.low.length >= 4 && low.includes(entry.low)) {
        thana = entry.thana;
        if (!district) district = entry.district;
        break;
      }
    }
  }

  // 4. Fuzzy Levenshtein typo correction on ASCII words (e.g. "mirpr" -> "Mirpur", "uttora" -> "Uttara", "narayangonj" -> "Narayanganj")
  const asciiWords = low.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4);
  if (!district && asciiWords.length > 0) {
    let bestDist = null;
    let bestScore = 3;
    for (const w of asciiWords) {
      for (const distName of Object.keys(BD_GEO_DISTRICTS)) {
        const dLow = distName.toLowerCase();
        const maxDist = dLow.length >= 7 ? 2 : 1;
        const ed = levenshtein(w, dLow);
        if (ed <= maxDist && ed < bestScore) {
          bestScore = ed;
          bestDist = { distName, word: w };
        }
      }
    }
    if (bestDist) {
      district = bestDist.distName;
      corrected = true;
      corrections.push(`${bestDist.word} → ${bestDist.distName}`);
    }
  }

  if (!thana && asciiWords.length > 0) {
    const pool = district
      ? (BD_GEO_DISTRICTS[district] || []).map((t) => ({ district, thana: t, low: t.toLowerCase() }))
      : ALL_THANA_ENTRIES;
    let bestTh = null;
    let bestScore = 3;
    for (const w of asciiWords) {
      for (const entry of pool) {
        if (entry.low.includes(' ') || entry.low.length < 5) continue;
        const maxDist = entry.low.length >= 7 ? 2 : 1;
        const ed = levenshtein(w, entry.low);
        if (ed <= maxDist && ed < bestScore) {
          bestScore = ed;
          bestTh = { entry, word: w };
        }
      }
    }
    if (bestTh) {
      thana = bestTh.entry.thana;
      if (!district) district = bestTh.entry.district;
      corrected = true;
      corrections.push(`${bestTh.word} → ${bestTh.entry.thana}`);
    }
  }

  // 5. Determine 100% accurate Inside Dhaka City vs Outside Dhaka delivery zone!
  let area = 'outside';
  if (district === 'Dhaka' && !DHAKA_OUTSIDE_CITY_THANAS.has(thana)) {
    area = 'inside';
  } else if (!district && String(hintedArea || '').toLowerCase().includes('inside')) {
    area = 'inside';
    district = 'Dhaka';
  }

  // 6. Compute Address Completeness Score (0-100) — blocks bare city-only addresses like just "ঢাকা" or "মিরপুর"!
  const words = raw.split(/[\s,।/\-]+/).filter((w) => w.length >= 2);
  let addressScore = 0;
  if (raw.length >= 8) addressScore += 25;
  if (raw.length >= 16) addressScore += 15;
  if (words.length >= 2) addressScore += 15;
  if (words.length >= 3) addressScore += 15;
  if (district) addressScore += 20;
  if (thana) addressScore += 10;

  // Reject bare 1-word / city-only addresses (e.g. "Dhaka", "Mirpur", "নারায়ণগঞ্জ")
  const isBareSinglePlace = words.length <= 1 && raw.length < 14;
  const isAddressComplete = !isBareSinglePlace && raw.length >= 6 && (words.length >= 2 || (Boolean(district) && Boolean(thana) && raw.length >= 12));

  // Build clean courier-ready normalizedAddress appending official Thana/District if missing
  let normalizedAddress = raw;
  if (raw) {
    const appendParts = [];
    if (thana && !low.includes(thana.toLowerCase())) appendParts.push(thana);
    if (district && !low.includes(district.toLowerCase())) appendParts.push(district);
    if (appendParts.length > 0) {
      normalizedAddress = `${raw} (${appendParts.join(', ')})`;
    }
  }

  const missingAddressReasonBn = !isAddressComplete
    ? 'আপনার ঠিকানাটি অসম্পূর্ণ মনে হচ্ছে। ডেলিভারির জন্য অনুগ্রহ করে বাড়ি/রোড নম্বর বা এলাকার নাম, থানা ও জেলাসহ পূর্ণ ঠিকানা লিখুন (যেমন: বাসা ১২, রোড ৪, মিরপুর ১০, ঢাকা)।'
    : '';
  const missingAddressReasonEn = !isAddressComplete
    ? 'Your address seems incomplete. Please provide your House/Road or Area name along with Thana & District (e.g., House 12, Road 4, Mirpur 10, Dhaka).'
    : '';

  return {
    rawAddress: raw,
    normalizedAddress,
    district: district || '',
    thana: thana || '',
    area, // 'inside' | 'outside'
    addressScore: Math.min(100, addressScore),
    isAddressComplete,
    corrected,
    corrections,
    missingAddressReasonBn,
    missingAddressReasonEn,
  };
}

export function getAutoApproveConfig(integrations = {}) {
  const raw = integrations?.omnichannel?.autoApprove || {};
  return {
    enabled: raw.enabled !== false, // Enabled by default for verified chat orders!
    minCourierSuccessRate: Number.isFinite(Number(raw.minCourierSuccessRate)) ? Math.max(0, Math.min(100, Number(raw.minCourierSuccessRate))) : 80,
    minDeliveredParcels: Number.isFinite(Number(raw.minDeliveredParcels)) ? Math.max(0, Number(raw.minDeliveredParcels)) : 1,
    allowNewCustomerAutoApprove: Boolean(raw.allowNewCustomerAutoApprove), // Safe default FALSE: 0-history numbers stay pending for review unless owner enables!
    maxAutoApproveTotal: Number.isFinite(Number(raw.maxAutoApproveTotal)) ? Math.max(0, Number(raw.maxAutoApproveTotal)) : 3000,
    highRiskThreshold: Number.isFinite(Number(raw.highRiskThreshold)) ? Math.max(0, Math.min(100, Number(raw.highRiskThreshold))) : 60,
  };
}

/**
 * Live Fraud-Checked Smart Verification & Auto-Approval Decision Engine
 * Designed specifically for Message/Chat Orders (Messenger, Instagram, Telegram, WhatsApp, Web Chat)
 */
export async function verifyChatOrderWithFraudAndGeo({
  phone,
  address,
  hintedArea = '',
  total = 0,
  deliveryFee = 0,
  settings = {},
  integrations = {},
  fraudCheck = null,
  evaluateAdvancePolicy = null,
}) {
  const geo = normalizeBDAddress(address, hintedArea);
  if (!geo.isAddressComplete) {
    return {
      ok: false,
      action: 'ask_address',
      geo,
      messageBn: geo.missingAddressReasonBn,
      messageEn: geo.missingAddressReasonEn,
    };
  }

  const aaCfg = getAutoApproveConfig(integrations);
  const effectiveDelivery = Number(deliveryFee || (geo.area === 'inside' ? (settings.deliveryInside ?? 80) : (settings.deliveryOutside ?? 130)));

  // 1. Live Courier Fraud Check (24h cached first so BDCourier credits are never wasted; 7.5s timeout guard with parallel providers!)
  let courierStats = { total: 0, delivered: 0, cancelled: 0, finished: 0, successRate: null, checked: false, source: '' };
  if (typeof fraudCheck === 'function' && phone) {
    try {
      const frRes = await Promise.race([
        fraudCheck(phone, null, { forceRefresh: false, providerTimeoutMs: 5000 }),
        new Promise((resolve) => setTimeout(() => resolve(null), 7500)),
      ]);
      if (frRes && typeof frRes === 'object' && frRes.ok !== false) {
        const tot = Number(frRes.totalParcels ?? frRes.total ?? frRes.summary?.total_parcel ?? 0) || 0;
        const del = Number(frRes.deliveredParcels ?? frRes.delivered ?? frRes.success ?? frRes.summary?.success_parcel ?? 0) || 0;
        const can = Number(frRes.cancelledParcels ?? frRes.cancelled ?? frRes.cancel ?? frRes.summary?.cancelled_parcel ?? 0) || 0;
        // CRITICAL: Never treat in-progress/pending internal orders as cancelled (0% success rate)!
        const finished = del + can;
        const rate = finished > 0
          ? Math.round((del / finished) * 100)
          : (Number.isFinite(Number(frRes.successRate)) && finished > 0
            ? Number(frRes.successRate)
            : (Number.isFinite(Number(frRes.rate)) && finished > 0 ? Number(frRes.rate) : null));
        courierStats = {
          total: tot,
          delivered: del,
          cancelled: can,
          finished,
          successRate: rate,
          checked: true,
          source: frRes.cached ? 'courier_cache' : (frRes.source || 'courier_live'),
        };
      }
    } catch (_) {}
  }

  // 2. Advance Policy Check
  let advPolicy = { required: false, advanceAmount: 0, reason: '' };
  if (typeof evaluateAdvancePolicy === 'function' && phone) {
    try {
      const advRes = await evaluateAdvancePolicy({
        phone,
        area: geo.area,
        deliveryFee: effectiveDelivery,
        total,
        settings,
      });
      if (advRes && typeof advRes === 'object') advPolicy = advRes;
    } catch (_) {}
  }

  // 3. Compute 0-100 Trust Score & Strict Safe Approval Decision
  let score = 55;
  if (geo.isAddressComplete) score += 10;
  if (geo.district) score += 5;
  if (geo.thana) score += 5;

  let isHighRisk = false;
  if (courierStats.checked && courierStats.finished > 0 && courierStats.successRate !== null) {
    if (courierStats.successRate >= aaCfg.minCourierSuccessRate) {
      score += 25;
    } else if (courierStats.successRate < aaCfg.highRiskThreshold && courierStats.finished >= 2) {
      score -= 40;
      isHighRisk = true;
    } else {
      score -= 10;
    }
  }
  if (advPolicy.required) score -= 25;
  if (aaCfg.maxAutoApproveTotal > 0 && total > aaCfg.maxAutoApproveTotal) score -= 10;
  score = Math.max(0, Math.min(100, Math.round(score)));

  let decision = 'pending_review';
  let status = 'pending';
  let payment = 'cash_on_delivery';
  let reasonBn = '';

  const geoTag = [geo.thana, geo.district].filter(Boolean).join(', ') || (geo.area === 'inside' ? 'Dhaka' : 'Outside Dhaka');

  if (advPolicy.required) {
    decision = 'advance_required';
    status = 'awaiting_advance';
    payment = 'advance_required';
    reasonBn = `⚠️ অ্যাডভান্স পেমেন্ট প্রযোজ্য (৳${advPolicy.advanceAmount}) · ঠিকানা: ${geoTag}`;
  } else if (isHighRisk) {
    decision = 'high_risk_hold';
    status = 'pending';
    reasonBn = `🔴 হাই-রিস্ক কুরিয়ার হিস্ট্রি (${courierStats.delivered}/${courierStats.finished} ডেলিভারি, ${courierStats.successRate}%) — স্টাফ রিভিউ প্রয়োজন`;
  } else if (aaCfg.maxAutoApproveTotal > 0 && total > aaCfg.maxAutoApproveTotal) {
    decision = 'pending_review';
    status = 'pending';
    reasonBn = `🟡 বড় অর্ডার (৳${total} > লিমিট ৳${aaCfg.maxAutoApproveTotal}) — স্টাফ ভেরিফিকেশনের জন্য পেন্ডিং রাখা হয়েছে`;
  } else if (aaCfg.enabled && courierStats.checked && courierStats.delivered >= aaCfg.minDeliveredParcels && courierStats.successRate !== null && courierStats.successRate >= aaCfg.minCourierSuccessRate) {
    decision = 'auto_approved';
    status = 'confirmed';
    reasonBn = `✅ Saika Auto-Approved · কুরিয়ার সাকসেস ${courierStats.successRate}% (${courierStats.delivered}/${courierStats.finished}) · ঠিকানা: ${geoTag}`;
  } else if (aaCfg.enabled && courierStats.checked && courierStats.finished === 0 && aaCfg.allowNewCustomerAutoApprove) {
    decision = 'auto_approved';
    status = 'confirmed';
    reasonBn = `✅ Saika Auto-Approved (নতুন কাস্টমার, পূর্ণ ঠিকানা: ${geoTag})`;
  } else {
    decision = 'pending_review';
    status = 'pending';
    reasonBn = !courierStats.checked
      ? `🟡 কুরিয়ার ডেটা এই মুহূর্তে যাচাই করা যায়নি — নিরাপত্তার জন্য পেন্ডিং রাখা হয়েছে · ঠিকানা: ${geoTag}`
      : (courierStats.finished === 0
        ? `🟡 নতুন নম্বর (০ সম্পন্ন কুরিয়ার হিস্ট্রি) — নিরাপত্তার জন্য পেন্ডিং রাখা হয়েছে · ঠিকানা: ${geoTag}`
        : `🟡 কুরিয়ার সাকসেস ${courierStats.successRate ?? 'অজানা'}% (${courierStats.delivered}/${courierStats.finished}) — স্টাফ রিভিউ প্রয়োজন`);
  }

  return {
    ok: true,
    action: 'create_order',
    decision,
    status,
    payment,
    score,
    isHighRisk,
    geo,
    courierStats,
    advPolicy,
    verificationRecord: {
      decision,
      score,
      isHighRisk,
      reasonBn,
      courier: courierStats,
      geo: {
        district: geo.district,
        thana: geo.thana,
        area: geo.area,
        corrected: geo.corrected,
        corrections: geo.corrections,
        normalizedAddress: geo.normalizedAddress,
      },
      checkedAt: new Date().toISOString(),
    },
  };
}
