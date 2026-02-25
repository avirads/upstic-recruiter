/**
 * geocodeService.js
 * Lightweight UK-focused geocoder using static postcode-area + city lookup.
 * No external API calls — instant, free, works offline.
 */

// UK postcode area → approximate [lat, lng]
const POSTCODE_AREAS = {
    'AB': [57.15, -2.09], 'AL': [51.75, -0.34], 'B': [52.48, -1.89],
    'BA': [51.38, -2.36], 'BB': [53.76, -2.48], 'BD': [53.79, -1.75],
    'BH': [50.72, -1.88], 'BL': [53.58, -2.43], 'BN': [50.82, -0.14],
    'BR': [51.41, 0.05], 'BS': [51.45, -2.59], 'BT': [54.60, -5.93],
    'CA': [54.89, -2.94], 'CB': [52.21, 0.13], 'CF': [51.48, -3.18],
    'CH': [53.19, -2.89], 'CM': [51.73, 0.47], 'CO': [51.89, 0.90],
    'CR': [51.37, -0.10], 'CT': [51.28, 1.08], 'CV': [52.41, -1.51],
    'CW': [53.10, -2.44], 'DA': [51.44, 0.21], 'DD': [56.46, -2.97],
    'DE': [52.92, -1.47], 'DG': [55.07, -3.61], 'DH': [54.78, -1.57],
    'DL': [54.52, -1.55], 'DN': [53.52, -1.13], 'DT': [50.71, -2.44],
    'DY': [52.51, -2.08], 'E': [51.55, -0.06], 'EC': [51.52, -0.09],
    'EH': [55.95, -3.19], 'EN': [51.65, -0.08], 'EX': [50.72, -3.53],
    'FK': [56.12, -3.94], 'FY': [53.82, -3.05], 'G': [55.86, -4.25],
    'GL': [51.87, -2.24], 'GU': [51.24, -0.77], 'HA': [51.58, -0.34],
    'HD': [53.65, -1.78], 'HG': [54.00, -1.54], 'HP': [51.75, -0.74],
    'HR': [52.06, -2.72], 'HS': [57.76, -7.02], 'HU': [53.74, -0.33],
    'HX': [53.73, -1.86], 'IG': [51.56, 0.07], 'IP': [52.06, 1.16],
    'IV': [57.48, -4.22], 'KA': [55.46, -4.63], 'KT': [51.38, -0.30],
    'KW': [58.44, -3.09], 'KY': [56.21, -3.15], 'L': [53.41, -2.98],
    'LA': [54.05, -2.80], 'LD': [52.25, -3.38], 'LE': [52.63, -1.13],
    'LL': [53.23, -3.83], 'LN': [53.23, -0.54], 'LS': [53.80, -1.55],
    'LU': [51.88, -0.42], 'M': [53.48, -2.24], 'ME': [51.39, 0.54],
    'MK': [52.04, -0.76], 'ML': [55.77, -3.98], 'N': [51.57, -0.10],
    'NE': [54.98, -1.61], 'NG': [52.95, -1.15], 'NN': [52.24, -0.89],
    'NP': [51.59, -2.99], 'NR': [52.63, 1.30], 'NW': [51.55, -0.17],
    'OL': [53.54, -2.12], 'OX': [51.75, -1.25], 'PA': [55.84, -4.43],
    'PE': [52.57, -0.24], 'PH': [56.65, -3.99], 'PL': [50.37, -4.14],
    'PO': [50.80, -1.09], 'PR': [53.76, -2.70], 'RG': [51.45, -1.00],
    'RH': [51.12, -0.19], 'RM': [51.57, 0.18], 'S': [53.38, -1.47],
    'SA': [51.65, -3.94], 'SE': [51.49, -0.06], 'SG': [51.90, -0.10],
    'SK': [53.39, -2.16], 'SL': [51.51, -0.65], 'SM': [51.36, -0.17],
    'SN': [51.56, -1.78], 'SO': [50.91, -1.40], 'SP': [51.07, -1.79],
    'SR': [54.91, -1.38], 'SS': [51.54, 0.71], 'ST': [52.98, -2.18],
    'SW': [51.46, -0.17], 'SY': [52.71, -2.75], 'TA': [51.02, -3.10],
    'TD': [55.60, -2.45], 'TF': [52.68, -2.49], 'TN': [51.13, 0.26],
    'TQ': [50.47, -3.53], 'TR': [50.26, -5.05], 'TS': [54.57, -1.23],
    'TW': [51.45, -0.33], 'UB': [51.55, -0.44], 'W': [51.51, -0.18],
    'WA': [53.39, -2.59], 'WC': [51.52, -0.12], 'WD': [51.66, -0.39],
    'WF': [53.68, -1.50], 'WN': [53.55, -2.63], 'WR': [52.19, -2.22],
    'WS': [52.59, -1.98], 'WV': [52.59, -2.13], 'YO': [53.96, -1.08],
    'ZE': [60.15, -1.15],
};

// Major UK cities (case-insensitive lookup)
const CITY_COORDS = {
    'london': [51.51, -0.13], 'manchester': [53.48, -2.24], 'birmingham': [52.48, -1.89],
    'leeds': [53.80, -1.55], 'glasgow': [55.86, -4.25], 'sheffield': [53.38, -1.47],
    'edinburgh': [55.95, -3.19], 'liverpool': [53.41, -2.98], 'bristol': [51.45, -2.59],
    'cardiff': [51.48, -3.18], 'belfast': [54.60, -5.93], 'nottingham': [52.95, -1.15],
    'newcastle': [54.98, -1.61], 'leicester': [52.63, -1.13], 'coventry': [52.41, -1.51],
    'bradford': [53.79, -1.75], 'stoke-on-trent': [53.00, -2.18], 'wolverhampton': [52.59, -2.13],
    'plymouth': [50.37, -4.14], 'derby': [52.92, -1.47], 'southampton': [50.91, -1.40],
    'portsmouth': [50.80, -1.09], 'aberdeen': [57.15, -2.09], 'dundee': [56.46, -2.97],
    'oxford': [51.75, -1.26], 'cambridge': [52.21, 0.12], 'york': [53.96, -1.08],
    'bath': [51.38, -2.36], 'exeter': [50.72, -3.53], 'norwich': [52.63, 1.30],
    'brighton': [50.82, -0.14], 'reading': [51.45, -0.97], 'luton': [51.88, -0.42],
    'swindon': [51.56, -1.78], 'milton keynes': [52.04, -0.76], 'cheltenham': [51.90, -2.07],
    'gloucester': [51.87, -2.24], 'swansea': [51.62, -3.94], 'newcastle upon tyne': [54.98, -1.61],
    'hull': [53.74, -0.33], 'middlesbrough': [54.57, -1.23], 'sunderland': [54.91, -1.38],
    'warrington': [53.39, -2.59], 'ipswich': [52.06, 1.16], 'peterborough': [52.57, -0.24],
    'preston': [53.76, -2.70], 'blackpool': [53.82, -3.05], 'stockport': [53.41, -2.16],
    'bolton': [53.58, -2.43], 'crawley': [51.11, -0.19], 'guildford': [51.24, -0.57],
    'slough': [51.51, -0.60], 'watford': [51.66, -0.40], 'harrogate': [54.00, -1.54],
    'chelmsford': [51.73, 0.47], 'colchester': [51.89, 0.90], 'maidstone': [51.27, 0.52],
    'canterbury': [51.28, 1.08], 'salisbury': [51.07, -1.80], 'winchester': [51.06, -1.31],
    'worcester': [52.19, -2.22], 'lincoln': [53.23, -0.54], 'chester': [53.19, -2.89],
    'hereford': [52.06, -2.72], 'inverness': [57.48, -4.22], 'stirling': [56.12, -3.94],
    'perth': [56.40, -3.44], 'bangor': [53.23, -4.13], 'wrexham': [53.05, -3.00],
    'darlington': [54.52, -1.55], 'durham': [54.78, -1.57], 'telford': [52.68, -2.49],
    'wigan': [53.55, -2.63], 'wakefield': [53.68, -1.50], 'barnsley': [53.55, -1.48],
    'doncaster': [53.52, -1.13], 'rotherham': [53.43, -1.36], 'huddersfield': [53.65, -1.78],
    'halifax': [53.73, -1.86], 'oldham': [53.54, -2.12], 'rochdale': [53.62, -2.16],
    'burnley': [53.79, -2.25], 'blackburn': [53.75, -2.48], 'lancaster': [54.05, -2.80],
    'carlisle': [54.89, -2.94], 'scarborough': [54.28, -0.40], 'grimsby': [53.57, -0.08],
    'scunthorpe': [53.59, -0.65], 'northampton': [52.24, -0.89], 'kettering': [52.40, -0.73],
    'corby': [52.49, -0.69], 'wellingborough': [52.30, -0.69], 'bedford': [52.14, -0.46],
    'stevenage': [51.90, -0.20], 'basildon': [51.58, 0.46], 'southend': [51.54, 0.71],
    'worthing': [50.81, -0.37], 'eastbourne': [50.77, 0.28], 'hastings': [50.85, 0.57],
    'taunton': [51.02, -3.10], 'torquay': [50.47, -3.53], 'truro': [50.26, -5.05],
    'barnstaple': [51.08, -4.06], 'weymouth': [50.61, -2.46], 'poole': [50.72, -1.98],
    'bournemouth': [50.72, -1.88], 'basingstoke': [51.27, -1.09], 'woking': [51.32, -0.56],
    'epsom': [51.33, -0.27], 'croydon': [51.37, -0.10], 'bromley': [51.41, 0.01],
    'greenwich': [51.48, 0.00], 'woolwich': [51.49, 0.07], 'stratford': [51.54, -0.00],
    'ilford': [51.56, 0.07], 'romford': [51.57, 0.18], 'enfield': [51.65, -0.08],
    'barnet': [51.65, -0.20], 'harrow': [51.58, -0.34], 'ealing': [51.51, -0.31],
    'hounslow': [51.47, -0.37], 'richmond': [51.46, -0.30], 'kingston': [51.41, -0.30],
    'sutton': [51.36, -0.19], 'wimbledon': [51.42, -0.21], 'hammersmith': [51.49, -0.22],
};

// Add jitter to avoid stacking
function jitter(val) {
    return val + (Math.random() - 0.5) * 0.02;
}

/**
 * Geocode a UK location string.
 * Attempts: city name match → postcode area match → null
 */
function geocode(location) {
    if (!location) return null;
    const cleaned = location.trim();

    // 1. Try city name (case-insensitive)
    const lower = cleaned.toLowerCase();
    for (const [city, coords] of Object.entries(CITY_COORDS)) {
        if (lower.includes(city)) {
            return [jitter(coords[0]), jitter(coords[1])];
        }
    }

    // 2. Try UK postcode area (first 1-2 alpha chars)
    const pcMatch = cleaned.match(/^([A-Za-z]{1,2})\d/);
    if (pcMatch) {
        const area = pcMatch[1].toUpperCase();
        const coords = POSTCODE_AREAS[area];
        if (coords) return [jitter(coords[0]), jitter(coords[1])];
    }

    // 3. Check if any postcode area appears anywhere in the string
    const anyPC = cleaned.match(/\b([A-Za-z]{1,2})\d{1,2}\b/);
    if (anyPC) {
        const area = anyPC[1].toUpperCase();
        const coords = POSTCODE_AREAS[area];
        if (coords) return [jitter(coords[0]), jitter(coords[1])];
    }

    return null;
}

/**
 * Geocode an array of job objects, returning only those with valid coordinates.
 */
function geocodeJobs(jobs) {
    const results = [];
    for (const job of jobs) {
        const coords = geocode(job.location);
        if (coords) {
            results.push({ ...job, lat: coords[0], lng: coords[1] });
        }
    }
    return results;
}

module.exports = { geocode, geocodeJobs };
