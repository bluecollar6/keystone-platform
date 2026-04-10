# Integration Research: LEEPA & FGCMLS

*Researched 2026-04-09*

---

## LEEPA (Lee County Property Appraiser) — Public API, Free, No Application

LEEPA runs public ArcGIS REST services with no authentication, no application process, and no cost.

### Confirmed Endpoints

**ParcelsWFS — Full Parcel Data (the goldmine)**
- URL: `https://gissvr4.leepa.org/gissvr/rest/services/ParcelsWFS/MapServer`
- 119 fields per parcel
- Supports JSON and GeoJSON output
- MaxRecordCount: 1,000 per query (pageable)

Key fields available:

| Field | Type | Description |
|-------|------|-------------|
| `OwnerName` | String | Property owner name |
| `Address1` | String | Property address line 1 |
| `Address2` | String | Property address line 2 |
| `City` | String | City |
| `State` | String | State |
| `ZIP` | String | ZIP code |
| `LandUseCode` | String | Land use code |
| `LandUseDesc` | String | Land use description |
| `Zoning` | String | Zoning code |
| `ZoningDesc` | String | Zoning description |
| `Legal` | String | Legal description |
| `Latitude` | Double | Latitude |
| `Longitude` | Double | Longitude |
| `PlatAcres` | Double | Acreage |
| `CondoName` | String | Condo name |
| `FOLIOID` | Integer | Links to ParcelInfo for valuations |
| `DORCode` | String | Department of Revenue code |
| `TaxingDistrict` | String | Taxing district |

**ParcelInfo — Valuations & Sales**
- URL: `https://gissvr.leepa.org/gissvr/rest/services/ParcelInfo/MapServer`
- 24 layers with property value data
- Linked to ParcelsWFS via `FOLIOID`

| Layer ID | Layer Name |
|----------|-----------|
| 0 | Tangible Business Names |
| 1 | Tangible Use Codes |
| 2 | Just Value Labels |
| 10 | Last Qualified Sale |
| 11 | Qualified Sales Ratios |
| 12 | Just Value |
| 13 | Market Value |
| 14 | Assessed Value |
| 15 | Taxable Value |
| 16 | SOH Cap Value |
| 17 | Land Value |
| 18 | Building Value |
| 19 | Non CT Sales |
| 21 | Delinquent Tax Advertising |
| 22 | Cert of Title Sales |
| 23 | Comparable Sales |

Value layer fields (e.g., layer 12 — Just Value):

| Field | Type | Description |
|-------|------|-------------|
| `FOLIOID` | Integer | Parcel ID (join key) |
| `Just` | Double | Just value (numeric) |
| `JustFormatted` | String | Just value (formatted) |
| `Market` | Double | Market value |
| `Assessed` | Double | Assessed value |
| `Taxable` | Double | Taxable value |
| `Building` | Double | Building value |
| `Land` | Double | Land value |

**ParcelDetails — Dimensions & Geometry**
- URL: `https://gissvr.leepa.org/gissvr/rest/services/ParcelDetails/MapServer`

### Field Mapping to Our Schema

| LEEPA Field | Our `PropertyRecord` Field |
|-------------|---------------------------|
| `OwnerName` | `ownerName` |
| `Address1 + City + State + ZIP` | `propertyAddress` |
| `Address1 + Address2 + City + State + ZIP` (mailing) | `mailingAddress` |
| Subdivision/`CondoName` | `subdivision` |
| `LandUseDesc` | `landUse` |
| `PlatAcres` | `acreage` |
| ParcelInfo `Assessed` (via FOLIOID join) | `assessedValue` |
| ParcelInfo `Market` (via FOLIOID join) | `marketValue` |
| `FOLIOID` | `parcelId` |

### Example Query

```
https://gissvr4.leepa.org/gissvr/rest/services/ParcelsWFS/MapServer/0/query?where=Address1+LIKE+'%2511500+GULF+HARBOUR%25'&outFields=*&f=json
```

### Implementation Estimate

- **Effort:** ~2 days
- **Blockers:** None
- **Cost:** Free (public data)
- **Code location:** `src/lib/leepa.ts` (interface exists, swap mock → real)

---

## FGCMLS (Florida Gulf Coast MLS) — Requires Application & License

FGCMLS provides listing data through the Trestle platform (CoreLogic/Cotality). Access requires a Technology Provider application and data license.

### Access Method

- **Platform:** Trestle (CoreLogic/Cotality)
- **API:** RESO Web API or RETS (Real Estate Transaction Standard)
- **Data format:** RESO Data Dictionary standard

### Cost Estimates

Pricing is not published. Must email for a quote. Here's what we know from comparable Florida MLSes:

| Component | Estimated Cost | Source |
|-----------|---------------|--------|
| Trestle platform fee | ~$85/month per feed | Trestle FAQ |
| FGCMLS data license fee | Unknown — varies by data type | RPCRA website |
| **Comparable total (small vendor)** | **$500–$2,000/month** | Industry range |

**Miami REALTORS comparison** (similar Florida MLS):

| Feed Type | Cost |
|-----------|------|
| Broker Trestle feed (own data) | $30/month |
| Broker Trestle feed (MLS-wide) | $100/month |
| Vendor Trestle feed | $85/month per feed |
| Bridge API (members) | Free |
| Vendor IDX Plus (1–10 clients) | $1,310/year |
| Vendor IDX Plus (11–50 clients) | $3,930/year |
| Vendor IDX Plus (51–250 clients) | Higher tiers available |

### Application Process

1. Email **mlstrestle@rpcra.org** requesting Technology Provider data license
2. Specify data type needed: IDX, VOW, or Broker Back Office feed
3. Three signatures required:
   - Office broker
   - FGCMLS staff
   - Technology provider
4. Setup fees apply (amount varies)

### Draft Inquiry Email

> **To:** mlstrestle@rpcra.org
> **Subject:** Technology Provider Data License Inquiry — RESO Web API
>
> Hello,
>
> We are building a SaaS platform for Southwest Florida real estate agents that includes IDX property search functionality. We would like to apply for Technology Provider access to FGCMLS listing data via the RESO Web API through Trestle.
>
> Could you please share:
> 1. The current fee schedule for Technology Provider data licenses (setup + monthly)
> 2. The application form and requirements
> 3. Timeline for approval
> 4. Any broker sponsorship requirements
>
> Thank you for your time.

### Alternative Approaches

If direct licensing cost is too high:

| Option | Pros | Cons |
|--------|------|------|
| **IDX Broker** (approved vendor) | Already has FGCMLS access, fast to integrate | Adds dependency + their pricing, less control |
| **Bridge Interactive** | Aggregator with broad MLS coverage | Middleman cost, may not have FGCMLS |
| **SimplyRETS** | Simple API wrapper over RETS/Web API | Still need underlying MLS license |
| **Beta agent's broker IDX feed** | Cheapest entry point (~$99/year at Miami) | Limited to one broker's authorized display |

### Implementation Estimate (once access is granted)

- **Effort:** ~3–4 days
- **Cost:** $85–$2,000/month (pending quote)
- **Code location:** `src/lib/mls.ts` (interface exists, swap `MockMLSProvider` → `RESOMLSProvider`)
- **Key work:** OAuth2 token auth, OData query mapping, field name mapping, photo retrieval, incremental sync

---

## Recommendation

1. **Start LEEPA now** — free, public, 2 days of work, immediate value for agent prospecting
2. **Send the FGCMLS inquiry email** — get actual pricing before committing
3. **Evaluate IDX Broker as fallback** — if FGCMLS direct license is >$500/month, an approved vendor may be more cost-effective at our stage

---

## Sources

- [FGCMLS Data Licensing — RPCRA](https://rpcra.org/mls/mls-information/data-licensing.html)
- [Miami REALTORS IDX/API Pricing](https://www.miamirealtors.com/mls/webapi/pricing/)
- [LEEPA ParcelInfo MapServer](https://gissvr.leepa.org/gissvr/rest/services/ParcelInfo/MapServer)
- [LEEPA ParcelsWFS MapServer](https://gissvr4.leepa.org/gissvr/rest/services/ParcelsWFS/MapServer)
- [LEEPA GeoView](https://gissvr.leepa.org/geoview2/)
- [LEEPA Property Data Search](https://www.leepa.org/search/propertysearch.aspx)
- [LEEPA Data Services](https://www.leepa.org/systems/DataSales.aspx)
- [Trestle Documentation — Cotality](https://trestle-documentation.corelogic.com/faq.html)
- [Repliers — Florida MLS API Guide](https://repliers.com/a-guide-to-florida-mls-apis-navigating-data-aggregation-across-10-major-mls-systems/)
