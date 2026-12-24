import { useEffect, useState } from 'react';
import { API_URL } from '../config';

// How many restaurants are listed, read once per visit so every page says the
// same number. null until known.
let known = null;
let asking = null;

export function useRestaurantCount() {
  const [count, setCount] = useState(known);
  useEffect(() => {
    if (known) return undefined;
    let gone = false;
    asking = asking || fetch(`${API_URL}/restaurants`)
      .then((res) => res.json())
      .then((data) => { known = (data.restaurants || []).length || null; })
      .catch(() => { asking = null; });
    asking.then(() => { if (!gone) setCount(known); });
    return () => { gone = true; };
  }, []);
  return count;
}
