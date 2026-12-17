<?php

namespace Database\Seeders;

use App\Models\WebsiteContent;
use Illuminate\Database\Seeder;

/**
 * Default bilingual copy and gallery for Dining → Ambiance / The Space.
 * Idempotent: creates rows only when (section, key) is missing — never overwrites admin edits.
 */
class WebsiteContentDiningSpaceSeeder extends Seeder
{
    public function run(): void
    {
        $scalars = [
            'space_eyebrow'       => 'Ambiance',
            'space_eyebrow_km'    => 'បរិយាកាស',
            'space_title'         => 'The Space',
            'space_title_km'      => 'ទីកន្លែង',
            'space_subtitle'      => 'Open-air pavilions, teak terraces, and candlelit salons framed by ocean breeze and tropical gardens.',
            'space_subtitle_km'   => 'ពន្លាធម្មជាតិបើកចំហ តុឈើប្រណីត និងសាលទទួលទានអាហារក្រោមពន្លុំទៀន អមដោយខ្យល់មាត់សមុទ្រ និងសួនត្រូពិច។',
        ];

        foreach ($scalars as $key => $value) {
            WebsiteContent::firstOrCreate(
                ['section' => 'dining', 'key' => $key],
                ['value' => $value]
            );
        }

        WebsiteContent::firstOrCreate(
            ['section' => 'dining', 'key' => 'space_gallery'],
            ['value' => json_encode($this->defaultGallery(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]
        );
    }

    /**
     * Mirrors solara-resort DINING_SPACE_GALLERY (6 items); URLs stored under `image` for CMS.
     *
     * @return list<array<string, string>>
     */
    private function defaultGallery(): array
    {
        return [
            [
                'id'     => 'space-pavilion',
                'title'  => 'Oceanfront Pavilion',
                'layout' => 'feature',
                'alt'    => 'Open-air teak dining pavilion overlooking tropical gardens and ocean breeze',
                'image'  => 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=1200&q=80',
            ],
            [
                'id'     => 'space-terrace',
                'title'  => 'Sunset Teak Terrace',
                'layout' => 'wide',
                'alt'    => 'Teak wood dining terrace framed by tropical palms and ambient sunset lighting',
                'image'  => 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
            ],
            [
                'id'     => 'space-candlelight',
                'title'  => 'Candlelit Salon Table',
                'layout' => 'square',
                'alt'    => 'Intimate candlelit dining table with elegant linen and warm glassware',
                'image'  => 'https://images.unsplash.com/photo-1550966871-3ed3cdb5ed0c?auto=format&fit=crop&w=600&q=80',
            ],
            [
                'id'     => 'space-garden',
                'title'  => 'Verdant Courtyard',
                'layout' => 'square',
                'alt'    => 'Lush tropical garden pathway connecting dining pavilions',
                'image'  => 'https://images.unsplash.com/photo-1525610553991-2bede1a236e2?auto=format&fit=crop&w=600&q=80',
            ],
            [
                'id'     => 'space-lounge',
                'title'  => 'Ocean Breeze Lounge',
                'layout' => 'wide',
                'alt'    => 'Relaxed open lounge area with soft ambient lanterns and ocean breeze',
                'image'  => 'https://images.unsplash.com/photo-1578474846511-04ba529f0b88?auto=format&fit=crop&w=800&q=80',
            ],
            [
                'id'     => 'space-architecture',
                'title'  => 'Colonial Pillars & Lanterns',
                'layout' => 'wide',
                'alt'    => 'Architectural teak pillars and high vaulted ceilings illuminated by warm evening lamps',
                'image'  => 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
            ],
        ];
    }
}