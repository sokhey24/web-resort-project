export function buildOfflineConciergeReply(query, language) {
  const lower = query.toLowerCase();

  if (
    lower.includes('check-in') ||
    lower.includes('checkin') ||
    lower.includes('time') ||
    lower.includes('checkout') ||
    query.includes('ម៉ោង') ||
    query.includes('ចូល') ||
    query.includes('ចេញ')
  ) {
    return language === 'km'
      ? 'នៅគ្រប់សាខារបស់ សូឡារ៉ា រីសត & ស្ប៉ា ម៉ោងចូលស្នាក់នៅ (Check-in) គឺចាប់ពីម៉ោង ១៤:០០ (២:០០ រសៀល) និងម៉ោងចាកចេញ (Check-out) គឺត្រឹមម៉ោង ១២:០០ (១២:០០ ថ្ងៃត្រង់)។ លោកអ្នកក៏អាចស្នើសុំចូលស្នាក់នៅមុនម៉ោងបានផងដែរ។'
      : 'Across all Solara Resort & Spa branches, standard check-in time is 14:00 (2:00 PM) and check-out is 12:00 (12:00 PM). Early check-in can be requested during booking.';
  }
  if (lower.includes('kampot') || query.includes('កំពត')) {
    return language === 'km'
      ? 'សាខា សូឡារ៉ា កំពត ស្ថិតនៅតាមបណ្តោយដងព្រែកដ៏ស្ងប់ស្ងាត់ មានទេសភាពភ្នំបូកគោ វីឡាអាងហែលទឹកឯកជន និងភោជនីយដ្ឋានអាហារសរីរាង្គ។ លោកអ្នកអាចមើលបន្ទប់ទំនេរនៅទំព័រ "ទីតាំងសាខា > កំពត"។'
      : 'Our Solara Kampot Branch sits along the tranquil river with panoramic views of Bokor Mountain, luxury pool villas, and farm-to-table dining. You can explore available rooms under Our Locations > Kampot.';
  }
  if (lower.includes('kep') || query.includes('កែប')) {
    return language === 'km'
      ? 'សាខា សូឡារ៉ា កែប ស្ថិតនៅក្បែរឆ្នេរសមុទ្រ ទទួលខ្យល់អាកាសបរិសុទ្ធ ម្ហូបអាហារសមុទ្រស្រស់ៗ និងផ្លូវដើរកម្សាន្តធម្មជាតិនៃឧទ្យានជាតិកែប។'
      : 'Solara Kep Branch is perched near the coast with refreshing ocean breezes, lush gardens, fresh seafood dining, and serene hill trails.';
  }
  if (lower.includes('siem reap') || lower.includes('angkor') || query.includes('សៀមរាប')) {
    return language === 'km'
      ? 'សាខា សូឡារ៉ា សៀមរាប ជារីសតបែបបេតិកភណ្ឌវប្បធម៌ខ្មែរ ជិតប្រាសាទអង្គរវត្ត មានអាងហែលទឹកទឹកប្រៃ និងស្ប៉ាបែបប្រណីតខ្មែរ។'
      : 'Solara Siem Reap Branch is an authentic heritage sanctuary minutes from Angkor Wat, featuring traditional Khmer architecture, saltwater pools, and luxury wellness suites.';
  }
  if (lower.includes('koh rong') || lower.includes('island') || lower.includes('beach') || query.includes('កោះរ៉ុង')) {
    return language === 'km'
      ? 'សាខា សូឡារ៉ា កោះរ៉ុង ផ្តល់ជូននូវបទពិសោធន៍កោះទេសចរណ៍ដ៏ស្រស់ស្អាត ឆ្នេរខ្សាច់សក្បុស ទឹកសមុទ្រថ្លាឈ្វេង និងវីឡាជាប់ឆ្នេរឯកជន។'
      : 'Solara Koh Rong Branch offers an exclusive island getaway with pristine white-sand beaches, crystal waters, and secluded oceanfront villas.';
  }
  if (lower.includes('pool') || lower.includes('villa') || query.includes('អាងហែលទឹក') || query.includes('វីឡា')) {
    return language === 'km'
      ? 'យើងមាន វីឡាអាងហែលទឹកឯកជន (Private Pool Villas) នៅសាខាកំពត សៀមរាប និងកោះរ៉ុង។ លោកអ្នកអាចជ្រើសរើសសាខាក្នុងប្រអប់កក់បន្ទប់ដើម្បីពិនិត្យតម្លៃ និងភាពទំនេរ!'
      : 'We feature exclusive Private Pool Villas at our Kampot, Siem Reap, and Koh Rong branches. Select any branch in our booking widget to view live availability!';
  }

  return language === 'km'
    ? 'សូមអរគុណសម្រាប់ការសាកសួរព័ត៌មានពី សូឡារ៉ា រីសត & ស្ប៉ា។ យើងខ្ញុំមានសាខា ៤ កន្លែងគឺ កំពត កែប សៀមរាប និងកោះរ៉ុង។ លោកអ្នកអាចចុច "ទីតាំងសាខា" ខាងលើ ឬប្រើរបារកក់បន្ទប់ដើម្បីជ្រើសរើសកាលបរិច្ឆេទស្នាក់នៅ។'
    : 'Thank you for inquiring with Solara Resort & Spa. We invite you to explore our branches in Kampot, Kep, Siem Reap, and Koh Rong. Select "Our Locations" above or use our search bar to reserve your sanctuary.';
}
