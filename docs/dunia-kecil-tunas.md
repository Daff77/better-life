# Dunia Kecil Tunas

![Delapan pose Tunas dan empat sampul cerita](images/dunia-kecil-tunas.png)

Semua gambar ada di [folder Tunas](../mobile/assets/images/tunas). [Daftar impor](../mobile/constants/TunasArt.ts) tersedia terpisah dari aset utama Better Life. Layar aplikasi belum memakai koleksi ini.

## Pemakaian

Pilih satu ilustrasi per kartu. Untuk pengingat singkat, gunakan pose transparan pada ukuran 56–96 dp dengan `resizeMode="contain"`. Untuk artikel, gunakan sampul 16:9 dengan judul di luar gambar.

| Pose PNG 512 × 512 | Momen |
| --- | --- |
| `breathe` | Jeda untuk mengatur napas |
| `focus` | Sesi fokus |
| `heart` | Dukungan saat kebiasaan terputus |
| `reach` | Pencapaian target |
| `carrot` | Catatan makan pertama |
| `waterSprout` | Merawat kebiasaan harian |
| `shop` | Daftar belanja |
| `map` | Pencarian tanpa hasil |

| Sampul JPEG 960 × 540 | Topik |
| --- | --- |
| `balancedBowl` | Porsi makan seimbang |
| `waterfallGlass` | Hidrasi |
| `marketBasket` | Belanja bahan lokal |
| `morningWalk` | Jalan pagi |

```tsx
import { Image } from "react-native";
import { TunasPoses } from "@/constants/TunasArt";

export function FocusArt() {
  return (
    <Image
      source={TunasPoses.focus}
      style={{ width: 80, height: 80 }}
      resizeMode="contain"
      accessible={false}
    />
  );
}
```

## Prompt ilustrasi

Ilustrasi dibuat dengan ImageGen bawaan. Dua lembar pose memakai [Tunas yang melambai](../mobile/assets/images/mascot/mascot-wave.png) sebagai acuan. Setiap pose dipisahkan dan diberi ruang transparan di tepinya.

### Tarik napas, fokus, hati, dan bintang

Create one square transparent 2 by 2 character sticker sprite sheet of four very minimalist original sprout mascot reactions, each exclusively based on the exact same character in reference image 1. The reference defines its silhouette, stroke, anatomy, palette, two emerald leaves and tiny face. New poses, not the same waving stance. Match the reference exactly. Equal scale across all 4. Each character is centered in its own invisible square quadrant with generous empty transparent space on all sides. No grid lines. Clear gutters between top and bottom rows, and between left and right columns. No lettering, NO white sticker keyline, no background, no floor, no drop shadows.
Character: a plump rounded mint green bean-shaped body, tiny legs and simple rounded stubby arms with no fingers, oval near-white mint belly, two big dark emerald leaves on ONE short single stem on its head, two tiny dark pine oval eyes, a tiny curved sweet smile, two flat round amber cheek spots. Simple thin dark green contour, gentle flat sage cel shadows, matte flat colors. Each character feels expressive just through the posture and expression. Big rounded simple shapes. Minimalist and legible even at 48px. NO busy details.
TOP LEFT: Mindful breathing. The sprout sitting peacefully in a meditation pose with feet forward and arms resting comfortably on its round tummy, eyes closed, relaxed smile and a single tiny curved breeze line off the side of its mouth.
TOP RIGHT: Focus. The sprout wearing simple oversized dark emerald over-ear headphones, band behind its sprout leaves, eyes gently closed, swaying slightly to a quiet beat and tapping one foot. A single small amber musical note floats to its right.
BOTTOM LEFT: Self compassion. The sprout standing with feet together hugging one simple soft golden amber heart against the front of its body with both hands, head tilted, eyes happy curved arcs and a little smile. No extra decoration.
BOTTOM RIGHT: Milestone. The sprout is mid-leap reaching with one hand up towards ONE plump five-point golden star hovering above its hand, one leg kicked up in joy, eyes open, mouth a joyful open smile. Both leaves always visible, two arms and two feet each. No extra decoration.
All four poses at 25% and 75% of width and height. Plenty of clear space between each full body character and its neighbors with no overlaps. Absolutely transparent background.

### Wortel, siram tanaman, belanja, dan peta

Create a single transparent square 2 by 2 character sticker sprite sheet with four different poses of the exact same original sprout mascot in the reference. Image 1 is only the character identity and art style reference. New drawings, preserve the likeness exactly, with identical design across poses. Separate transparent cutouts. Each pose centered in its own invisible square quadrant with generous empty transparent space all around it. The middle horizontal and vertical gutters must be clear. No grids, labels, type, numbers, borders, background, floor or drop shadows. No white sticker keyline.
Character: a plump rounded bean-shaped mint green body, tiny legs and simple rounded arms, oval near-white mint belly, two big dark emerald leaves on a short single stem on its head, two tiny dark pine oval eyes, curved sweet small smile, two flat round amber cheek spots. Simple hand drawn thin dark green contour, gentle flat sage cel shadows, matte flat fills just like reference. Charming readable silhouettes for a small health app. Limited accent colors amber and green. Full body ALWAYS including both intact leaves, keep feet and props well within each cell.
TOP LEFT: The sprout stands proudly hugging a big orange carrot with a green leafy tuft, tilting its head happily toward the carrot.
TOP RIGHT: The sprout in profile three-quarter view is carefully watering a little two-leaf seedling in a tiny terracotta pot with a tiny golden yellow watering can, three small blue water drops falling from the spout.
BOTTOM LEFT: The sprout walking happily carrying a tan woven shopping basket in one hand, green bok choy and a bright red tomato peeking out from the basket. Other arm swinging backwards.
BOTTOM RIGHT: The sprout is sitting down holding an unfolded pale cream and mint paper hiking map in both hands, with a simple dotted path and a small amber location pin symbol on the map, looking over the top of the map with curiosity. No words.
Maintain four equal character scales, center them at (25%,25%), (75%,25%), (25%,75%), (75%,75%) with ample margins, elements never touch. Completely transparent background.

### balanced-bowl

Use case: illustration-story. Create ONE 16:9 horizontal full-bleed editorial illustration, a premium wellness article cover from a series called Tiny Worlds of Indonesia, with absolutely NO lettering. One memorable optical metaphor: an everyday object contains a living miniature world. A wide shallow ivory ceramic bowl seen from slightly above. In its front half: delicious and clearly recognizable crisp bok choy, slices of honey-grilled chicken, a jammy half egg like a sunrise, little red cherry tomatoes, cucumber. In its back half, the white rice transforms seamlessly into a tiny living landscape of sculpted green terraced rice paddies climbing to a pair of miniature Indonesian coconut palms and a solitary small wooden field hut with a straw roof, wisps of ivory steam like clouds on the summit. The boundary between food and land feels magical. Bowl on the table, no other dish.
Art direction: hand-painted Scandinavian editorial gouache on subtly grainy paper, matte opaque layered brush shapes, confident simplified masses with very selective fine painted details, no outlines, the charm of a Japanese picture book. Restrained palette of deep emerald #0e7a52, sage greens, mint, ivory and honey amber #f3b23c, dark pine #141c18 shadows. Soft sunlight from upper left and a soft sage cast shadow toward lower right. Clean spacious light cool mint-grey #e2eee7 seamless tabletop background, with soft cropped dappled shadows of leaves at far edges, NO scenery outside the hero object. Horizontal, one single compact centered hero silhouette occupies around 60 percent of the width and 75 percent of total height. Plenty of negative space all around, nothing cropped. Designed for a small landscape mobile card. No border, no labels, no text, no watermark, no vignette, no busy clutter, no photorealism, no 3D render, no collage.

### waterfall-glass

Use case: illustration-story. Create ONE 16:9 horizontal full-bleed editorial illustration, a premium wellness article cover from a series called Tiny Worlds of Indonesia, with absolutely NO lettering. One memorable optical metaphor: an everyday object contains a living miniature world. A large low, straight sided thick clear drinking tumbler, 3/4 full of translucent pale aquamarine water, on a mint tabletop. Inside this glass lives a miniature tropical spring: a ribbon of pure white waterfall cascades from a miniature lush dark emerald mossy rock ledge rising just above the rim into the drinking water with delicate white ripples. Two giant realistic fresh mint leaves emerge at the top like tropical trees. A thin sunny yellow lemon wheel perches on the left rim and reads like a sun, a few tiny bubbles. A little reflected caustic light on the table and a couple of water droplets. The single glass silhouette must read at a glance. Keep shapes clean and simplified.
Art direction: hand-painted Scandinavian editorial gouache on subtly grainy paper, matte opaque layered brush shapes, confident simplified masses with very selective fine painted details, no outlines, the charm of a Japanese picture book. Restrained palette of deep emerald #0e7a52, sage greens, mint, ivory and honey amber #f3b23c, dark pine #141c18 shadows. Soft sunlight from upper left and a soft sage cast shadow toward lower right. Clean spacious light cool mint-grey #e2eee7 seamless tabletop background, with soft cropped dappled shadows of leaves at far edges, NO scenery outside the hero object. Horizontal, one single compact centered hero silhouette occupies around 60 percent of the width and 75 percent of total height. Plenty of negative space all around, nothing cropped. Designed for a small landscape mobile card. No border, no labels, no text, no watermark, no vignette, no busy clutter, no photorealism, no 3D render, no collage.

### market-basket

Use case: illustration-story. Create ONE 16:9 horizontal full-bleed editorial illustration, a premium wellness article cover from a series called Tiny Worlds of Indonesia, with absolutely NO lettering. One memorable optical metaphor: an everyday object contains a living miniature world. A round open honey-colored woven bamboo shopping basket filled with beautiful oversized Indonesian produce, on a tabletop, seen a little from above. A halved slab of fresh soybean tempeh half unwrapped from its dark banana leaf, three brown eggs, crisp green pak choi, a couple vivid tomatoes and a small orange carrot. The rear of the basket transforms into a tiny Indonesian morning market, a single miniature wooden produce stand with a jaunty emerald and ivory striped fabric scalloped awning above small oranges, tucked in between the big vegetables as though the market lives IN the basket. A little palm behind the awning. No handles blocking the display. No signage.
Art direction: hand-painted Scandinavian editorial gouache on subtly grainy paper, matte opaque layered brush shapes, confident simplified masses with very selective fine painted details, no outlines, the charm of a Japanese picture book. Restrained palette of deep emerald #0e7a52, sage greens, mint, ivory and honey amber #f3b23c, dark pine #141c18 shadows. Soft sunlight from upper left and a soft sage cast shadow toward lower right. Clean spacious light cool mint-grey #e2eee7 seamless tabletop background, with soft cropped dappled shadows of leaves at far edges, NO scenery outside the hero object. Horizontal, one single compact centered hero silhouette occupies around 60 percent of the width and 75 percent of total height. Plenty of negative space all around, nothing cropped. Designed for a small landscape mobile card. No border, no labels, no text, no watermark, no vignette, no busy clutter, no photorealism, no 3D render, no collage.

### morning-walk

Use case: illustration-story. Create ONE 16:9 horizontal full-bleed editorial illustration, a premium wellness article cover from a series called Tiny Worlds of Indonesia, with absolutely NO lettering. One memorable optical metaphor: an everyday object contains a living miniature world. One beautiful ivory low-top walking sneaker resting on a tabletop, side view with toe toward left, dark emerald heel panel and honey yellow accents, white laces, absolutely unbranded. A winding creamy walking trail flows from its tied shoelace up and over a miniature lush green hilly landscape growing from inside the opening of the shoe, to two small arching tropical coconut palms and a single tiny wooden rest pavilion on top of a hill, with a solid warm amber sun rising behind. A tiny human walker wearing an orange shirt and dark green trousers walking along the trail for scale. The shoe must be the unmistakable silhouette. Graceful, unexpected visual poetry.
Art direction: hand-painted Scandinavian editorial gouache on subtly grainy paper, matte opaque layered brush shapes, confident simplified masses with very selective fine painted details, no outlines, the charm of a Japanese picture book. Restrained palette of deep emerald #0e7a52, sage greens, mint, ivory and honey amber #f3b23c, dark pine #141c18 shadows. Soft sunlight from upper left and a soft sage cast shadow toward lower right. Clean spacious light cool mint-grey #e2eee7 seamless tabletop background, with soft cropped dappled shadows of leaves at far edges, NO scenery outside the hero object. Horizontal, one single compact centered hero silhouette occupies around 60 percent of the width and 75 percent of total height. Plenty of negative space all around, nothing cropped. Designed for a small landscape mobile card. No border, no labels, no text, no watermark, no vignette, no busy clutter, no photorealism, no 3D render, no collage.
