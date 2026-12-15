// Six minutes per day, one woodland year per real day.
export const daysPerYear = 86400 / 360
export const woodlandDay = years => 1 + Math.min(daysPerYear - 1, Math.floor((years - Math.floor(years)) * daysPerYear + 1e-9))
