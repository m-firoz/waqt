# Offline city list

`cities.json` is built by `scripts/make-cities.mjs` from the GeoNames **cities15000** dataset
(every place with a population of 15,000 or more), with country and region names from
GeoNames' `countryInfo.txt` and `admin1CodesASCII.txt`. Fields are trimmed to name,
coordinates, country, region, IANA time zone and population, plus a few common old names
(e.g. Chittagong for Chattogram).

Data © [GeoNames](https://www.geonames.org), licensed under
[Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
