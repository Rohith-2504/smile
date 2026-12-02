/** Small bits of copy that depend on the visitor's own clock. Activity content comes from the backend (/api/activities). */

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return "Late night aa? Take it slow ✿";
  if (h < 12) return "Good morning — chai ready aa? ☕";
  if (h < 17) return "Good afternoon — lunch ayyinda?";
  if (h < 21) return "Good evening — day ela undi?";
  return "Hey, night owl 🌙";
}
