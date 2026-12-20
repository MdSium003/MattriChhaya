// The privacy policy and the terms, in plain words, Bangla first.
// Keep them true to what the code does; change both when it changes.

type Section = { h: string; p: string[] }
type Doc = { title: string; updated: string; intro: string; sections: Section[] }

const UPDATED_BN = 'হালনাগাদ: ২০ ডিসেম্বর ২০২৬'
const UPDATED_EN = 'Updated 20 December 2026'

export const privacy: Record<'bn' | 'en', Doc> = {
  bn: {
    title: 'গোপনীয়তা নীতি',
    updated: UPDATED_BN,
    intro: 'মাতৃছায়া এখন একটি প্রোটোটাইপ। এখানে কোন তথ্য নেওয়া হয়, কেন, কোথায় রাখা হয় আর কে দেখতে পায়, তা লেখা আছে।',
    sections: [
      { h: 'পাইলটের আবেদন', p: [
        'আবেদন ফর্মে আপনি ক্লিনিকের নাম, আপনার নাম, মোবাইল নম্বর, জেলা আর মাসে আনুমানিক নতুন মায়ের সংখ্যা দেন।',
        'এগুলো আমাদের ডেটাবেসে (Supabase) আর দলের একটি Google Sheet-এ রাখা হয়, শুধু আপনার সঙ্গে পাইলট নিয়ে যোগাযোগের জন্য। আমরা এগুলো বিক্রি করি না, বিজ্ঞাপনে ব্যবহার করি না।',
      ] },
      { h: 'ক্লিনিক আর মায়েদের তথ্য', p: [
        'ক্লিনিক মাকে নিবন্ধন করলে তাঁর নাম, বয়স, ফোন, পরিবারের ফোন (ঐচ্ছিক), গর্ভধারণের তথ্য, রক্তচাপ, কলের উত্তর আর বার্তা রাখা হয়। এই তথ্যের দায়িত্ব ক্লিনিকের; মাতৃছায়া ক্লিনিকের হয়ে তা সংরক্ষণ ও প্রক্রিয়া করে।',
        'প্রতিটি ক্লিনিক শুধু নিজের মায়েদের তথ্য দেখে। ক্লিনিকের ভেতরে কে কী দেখতে বা বদলাতে পারেন, তা ভূমিকা অনুযায়ী (অ্যাডমিন, ডাক্তার, রিসেপশন) ঠিক হয়, আর প্রতিটি বদল অডিট লগে লেখা থাকে।',
        'মা নিজের পাতায় ঢোকেন ফোনে আসা এককালীন কোড দিয়ে, আর শুধু নিজের তথ্যই দেখেন।',
      ] },
      { h: 'সম্মতি আর আপনার অধিকার', p: [
        'নিবন্ধনের সময় মাকে পড়ে শোনানো হয়, আর তিনি আলাদা করে রাজি হন: সাপ্তাহিক কলে, পরিবারের এসএমএসে, আর তথ্য সংরক্ষণে।',
        'ব্যক্তিগত তথ্য সুরক্ষা অধ্যাদেশ ২০২৫ অনুযায়ী মা যেকোনো সময় ক্লিনিকের মাধ্যমে তাঁর সব তথ্যের কপি চাইতে, ভুল ঠিক করাতে, কল বা এসএমএসের সম্মতি তুলে নিতে, অথবা সব তথ্য মুছে ফেলতে বলতে পারেন। মুছে ফেললে তা আর ফেরানো যায় না।',
      ] },
      { h: 'স্বয়ংক্রিয় বিশ্লেষণ', p: [
        'মায়ের লেখা বা কথা বিপদ সংকেতের জন্য পড়া হয়, আর ঝুঁকি ও ঝরে পড়ার সম্ভাবনা হিসাব করা হয়। এগুলো শুধু ডাক্তারকে আগে জানানোর জন্য; চিকিৎসার সিদ্ধান্ত সবসময় ডাক্তারের।',
      ] },
      { h: 'তথ্য কোথায় থাকে', p: [
        'এই প্রোটোটাইপের তথ্য Supabase-এ থাকে, যার সার্ভার এখন বাংলাদেশের বাইরে। প্রোটোটাইপে শুধু কাল্পনিক তথ্য ব্যবহার করা হয়। আসল রোগীর তথ্য নেওয়ার আগে সার্ভার বাংলাদেশে সরিয়ে আনা হবে।',
        'এসএমএস আর কল যাবে বিটিআরসি-অনুমোদিত প্রোভাইডারের মাধ্যমে; প্রোভাইডার শুধু নম্বর আর বার্তা পায়।',
      ] },
      { h: 'যোগাযোগ', p: ['গোপনীয়তা নিয়ে প্রশ্ন বা অনুরোধ থাকলে পাইলটের আবেদন ফর্মে লিখে পাঠান; আমরা ফোন করে উত্তর দেব। মায়েরা তাঁদের ক্লিনিকের সঙ্গে যোগাযোগ করবেন।'] },
    ],
  },
  en: {
    title: 'Privacy policy',
    updated: UPDATED_EN,
    intro: 'Mattrichaya is a prototype. This page says what information it takes, why, where it is kept and who can see it.',
    sections: [
      { h: 'Pilot applications', p: [
        'The application form asks for the clinic’s name, your name, a mobile number, the district and roughly how many new mothers a month.',
        'We keep these in our database (Supabase) and in the team’s Google Sheet, only to contact you about a pilot. We do not sell them or use them for advertising.',
      ] },
      { h: 'Clinic and mothers’ records', p: [
        'When a clinic enrols a mother it records her name, age, phone, an optional family phone, pregnancy details, blood pressure, call answers and messages. The clinic is responsible for these records; Mattrichaya stores and processes them on the clinic’s behalf.',
        'Each clinic sees only its own mothers. Within a clinic, what each person can see or change depends on their role (admin, doctor, front desk), and every change is written to an audit log.',
        'A mother signs in to her own page with a one-time code sent to her phone, and sees only her own record.',
      ] },
      { h: 'Consent and your rights', p: [
        'At enrolment the consent is read aloud and she agrees separately to the weekly calls, to SMS to her family, and to her data being kept.',
        'Under the Personal Data Protection Ordinance 2025 she can, through her clinic, ask for a copy of all her data, have it corrected, withdraw consent to calls or SMS, or have everything erased. Erasure cannot be undone.',
      ] },
      { h: 'Automated reading', p: [
        'What a mother writes or says is read for danger signs, and her risk and her chance of dropping out are estimated. These only make sure the doctor knows sooner; the doctor always makes the decisions about her care.',
      ] },
      { h: 'Where the data is kept', p: [
        'This prototype keeps its data with Supabase, on servers currently outside Bangladesh, and uses fictional data only. Hosting will move to Bangladesh before any real patient is enrolled.',
        'SMS and calls will go through a BTRC-approved provider, which receives only the number and the message.',
      ] },
      { h: 'Contact', p: ['For privacy questions or requests, write to us through the pilot application form and we will call you back. Mothers should contact their clinic.'] },
    ],
  },
}

export const terms: Record<'bn' | 'en', Doc> = {
  bn: {
    title: 'ব্যবহারের শর্ত',
    updated: UPDATED_BN,
    intro: 'মাতৃছায়া ব্যবহার করলে আপনি এই শর্তগুলো মেনে নিচ্ছেন।',
    sections: [
      { h: 'এটি কী, আর কী নয়', p: [
        'মাতৃছায়া ক্লিনিকের জন্য একটি ফলো-আপ ও সতর্কতা ব্যবস্থা। এটি চিকিৎসক নয়, রোগ নির্ণয় করে না, চিকিৎসা দেয় না।',
        'এটি জরুরি সেবার বিকল্প নয়। বিপদ সংকেত দেখা দিলে দেরি না করে কাছের হাসপাতালে যান।',
      ] },
      { h: 'প্রোটোটাইপ', p: [
        'সাইটটি এখন প্রোটোটাইপ। এসএমএস আর কল পরীক্ষামূলক মোডে চলে, আর শুধু কাল্পনিক তথ্য ব্যবহার করতে হবে। আসল রোগীর তথ্য দেবেন না।',
      ] },
      { h: 'ক্লিনিকের দায়িত্ব', p: [
        'ক্লিনিক নিশ্চিত করবে যে প্রতিটি মায়ের সম্মতি নেওয়া হয়েছে, কর্মীদের অ্যাকাউন্ট শুধু তাঁরাই ব্যবহার করেন, আর সতর্কতা এলে একজন চিকিৎসক তা দেখেন।',
      ] },
      { h: 'পাইলট ও মূল্য', p: [
        'পাইলট ৯০ দিন, ৫০ জন মা পর্যন্ত বিনামূল্যে। এরপরের মূল্য (প্রতি গর্ভধারণ, মাসিক প্ল্যান বা সাফল্য ফি) ক্লিনিকের সঙ্গে লিখিত চুক্তিতে ঠিক হবে।',
      ] },
      { h: 'দায়', p: [
        'প্রোটোটাইপটি যেমন আছে তেমন দেওয়া হচ্ছে। সতর্কতা দেরিতে আসা, না আসা বা ভুল হওয়ার সম্ভাবনা থাকে; চিকিৎসার সিদ্ধান্তের দায় চিকিৎসকের।',
      ] },
    ],
  },
  en: {
    title: 'Terms of use',
    updated: UPDATED_EN,
    intro: 'By using Mattrichaya you agree to these terms.',
    sections: [
      { h: 'What it is, and is not', p: [
        'Mattrichaya is a follow-up and alerting service for clinics. It is not a clinician; it does not diagnose or treat.',
        'It does not replace emergency care. If a danger sign appears, go to the nearest hospital without waiting.',
      ] },
      { h: 'A prototype', p: [
        'The site is a prototype. SMS and calls run in test mode, and only fictional data may be used. Do not enter real patient information.',
      ] },
      { h: 'The clinic’s part', p: [
        'The clinic makes sure every mother has given consent, that staff accounts are used only by their owners, and that a clinician looks at every alert.',
      ] },
      { h: 'Pilot and price', p: [
        'The pilot is free for 90 days and up to 50 mothers. After that, the price (per pregnancy, a monthly plan or a success fee) is set in a written agreement with the clinic.',
      ] },
      { h: 'Liability', p: [
        'The prototype is provided as it is. Alerts can be late, missing or wrong; responsibility for clinical decisions stays with the clinician.',
      ] },
    ],
  },
}
