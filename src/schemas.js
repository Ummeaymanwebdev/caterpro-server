import { z } from 'zod';

const text = (min, max) => z.string().trim().min(min).max(max);
const imageUrl = z.url({ protocol: /^https?$/, message: 'Enter a valid image URL' });
const optionalImage = z.union([z.literal(''), imageUrl]).default('');

export const menuItem = z.object({
  name: text(2, 80),
  image: optionalImage,
  description: text(3, 240),
  category: z.enum(['Appetizer', 'Main Course', 'Side', 'Dessert', 'Beverage']),
});

export const packageInput = z.object({
  name: text(3, 100),
  description: text(20, 1500),
  categoryId: text(1, 40),
  images: z.array(imageUrl).min(1, 'Add at least one image').max(5),
  pricePerPerson: z.coerce.number().int().min(50).max(100000),
  minGuests: z.coerce.number().int().min(1).max(5000),
  menu: z.array(menuItem).min(1, 'Add at least one menu item').max(60),
  info: z.string().trim().max(1500).default(''),
  isAvailable: z.boolean().default(true),
});

export const bookingInput = z.object({
  packageId: text(1, 40),
  eventType: text(3, 60),
  eventDate: z.iso.date(),
  location: text(5, 200),
  guests: z.coerce.number().int().min(1).max(10000),
  phone: z.string().trim().regex(/^\+?[0-9 -]{10,17}$/, 'Enter a valid phone number'),
  notes: z.string().trim().max(1000).default(''),
});

export const categoryInput = z.object({
  name: text(3, 60),
  description: text(10, 300),
  image: imageUrl,
});

export const reviewInput = z.object({
  bookingId: text(1, 40),
  rating: z.coerce.number().int().min(1).max(5),
  comment: text(10, 600),
});

export const businessInput = z.object({
  businessName: text(2, 100),
  description: text(10, 800),
  contact: text(10, 20),
  address: text(5, 200),
  image: optionalImage,
});

export const partnerInput = z.object({
  businessName: text(2, 100),
  contact: text(10, 20),
  message: text(10, 800),
});

export const contactInput = z.object({
  name: text(2, 80),
  email: z.email(),
  message: text(10, 1000),
});
