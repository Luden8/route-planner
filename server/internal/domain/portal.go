// The order tracking page: what a customer sees of one stop when they type its tracking number.
// It shows that stop and no other, and only what the team chose to show.
package domain

import (
	"fmt"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// What the page says of the order.
const (
	TrackPreparing    = "preparing"
	TrackOnItsWay     = "on-its-way"
	TrackDone         = "done"
	TrackNotDelivered = "not-delivered"
)

// What the gallery shows of the photos taken at the stop.
const (
	GalleryOff   = "off"
	GalleryAll   = "all"
	GalleryFirst = "first"
	GalleryLast  = "last"
)

// Where the arrival time comes from: the plan of the route, or the plan moved by how late the driver is.
const (
	ETAPlanned   = "planned"
	ETAPredicted = "predicted"
)

const (
	ErrNoTracked = NotFoundError("No order has that tracking number")

	maxLogoURL      = 500
	maxPortalPhone  = 40
	maxOrderTitle   = 100
	maxOrderFields  = 30
	maxETAPadding   = 12 * 60
	maxHideHours    = 24 * 365
	maxDriverWithin = 24 * 60
)

// OrderFields are the things of an order that the page may show, by their name; a field of the stop is
// custom_fields.<name>.
var OrderFields = []string{"order_no", "invoice_no", "reference_no", "customer_name", "alias", "service_type", "pieces", "weight", "cube"}

var orderFieldLabels = map[string]string{
	"order_no": "Order No", "invoice_no": "Invoice No", "reference_no": "Reference No", "customer_name": "Customer",
	"alias": "Alias", "service_type": "Service Type", "pieces": "Pieces", "weight": "Weight", "cube": "Cube",
}

// TrackingPage is how the page looks and when it hides things. Its zero value shows the driver's name and the
// address, and no photos, notes or order fields.
type TrackingPage struct {
	// LogoURL is a picture at a public address, shown at the top.
	LogoURL string
	// BaseURL is the address the pages of customers are at, such as https://track.example.com; messages use it for their links.
	BaseURL        string
	HideDriverName bool
	// Phone is the number the customer may call; empty shows none.
	Phone       string
	HideAddress bool
	// ETAPadding is added to the arrival time to make a window, in minutes.
	ETAPadding int
	// ExpireHours hides the details of the order that long after the visit; 0 never.
	ExpireHours int
	// HideAddressHours hides where the customer is that long after the visit; 0 never.
	HideAddressHours int
	// DriverWithin shows the driver on the map only when the arrival is that near, in minutes; 0 always.
	DriverWithin int
	// ETASource is ETAPlanned or ETAPredicted; empty is planned.
	ETASource  string
	OrderTitle string
	// OrderFields are those of OrderFields, and custom_fields.<name>, in the order they are shown.
	OrderFields []string
	// Gallery is one of the Gallery values; empty is off.
	Gallery   string
	ShowNotes bool
}

func (t TrackingPage) Source() string {
	if t.ETASource == ETAPredicted {
		return ETAPredicted
	}
	return ETAPlanned
}

func (t TrackingPage) GalleryMode() string {
	if t.Gallery == "" {
		return GalleryOff
	}
	return t.Gallery
}

func knownOrderField(name string) bool {
	if slices.Contains(OrderFields, name) {
		return true
	}
	rest, ok := strings.CutPrefix(name, customPrefix)
	return ok && rest != "" && utf8.RuneCountInString(rest) <= 100
}

// SetTrackingPage replaces how the page looks.
func (d *Directory) SetTrackingPage(t TrackingPage) error {
	t.LogoURL, t.Phone, t.OrderTitle = strings.TrimSpace(t.LogoURL), strings.TrimSpace(t.Phone), strings.TrimSpace(t.OrderTitle)
	t.BaseURL = strings.TrimRight(strings.TrimSpace(t.BaseURL), "/")
	if t.Gallery == "" {
		t.Gallery = GalleryOff
	}
	if t.ETASource == "" {
		t.ETASource = ETAPlanned
	}
	switch {
	case t.LogoURL != "" && !publicURL(t.LogoURL):
		return RuleError("The logo is a web address that begins with http:// or https://")
	case t.BaseURL != "" && !publicURL(t.BaseURL):
		return RuleError("The address is a web address that begins with http:// or https://")
	case utf8.RuneCountInString(t.Phone) > maxPortalPhone:
		return RuleError(fmt.Sprintf("The phone number is at most %d characters", maxPortalPhone))
	case utf8.RuneCountInString(t.OrderTitle) > maxOrderTitle:
		return RuleError(fmt.Sprintf("The title is at most %d characters", maxOrderTitle))
	case t.ETAPadding < 0 || t.ETAPadding > maxETAPadding:
		return RuleError(fmt.Sprintf("The padding is 0 to %d minutes", maxETAPadding))
	case t.ExpireHours < 0 || t.ExpireHours > maxHideHours || t.HideAddressHours < 0 || t.HideAddressHours > maxHideHours:
		return RuleError(fmt.Sprintf("Hours are 0 to %d", maxHideHours))
	case t.DriverWithin < 0 || t.DriverWithin > maxDriverWithin:
		return RuleError(fmt.Sprintf("The time to arrival is 0 to %d minutes", maxDriverWithin))
	case t.ETASource != ETAPlanned && t.ETASource != ETAPredicted:
		return RuleError("The arrival time is planned or predicted")
	case !slices.Contains([]string{GalleryOff, GalleryAll, GalleryFirst, GalleryLast}, t.Gallery):
		return RuleError("The gallery is off, all, first or last")
	case len(t.OrderFields) > maxOrderFields:
		return RuleError(fmt.Sprintf("At most %d fields", maxOrderFields))
	}
	for i, f := range t.OrderFields {
		switch {
		case !knownOrderField(f):
			return RuleError("Unknown field: " + f)
		case slices.Contains(t.OrderFields[:i], f):
			return RuleError("A field is chosen twice: " + f)
		}
	}
	d.TrackingPage = t
	return nil
}

func publicURL(s string) bool {
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" && utf8.RuneCountInString(s) <= maxLogoURL
}

// Tracked is what the page shows of one stop. Minutes are from midnight of Date.
type Tracked struct {
	Number  string
	Status  string
	Date    string
	Logo    string
	Driver  string
	Phone   string
	Address string
	// Lat and Lng are where the customer is; nil when the address is hidden.
	Lat, Lng *float64
	// From and To are the arrival; nil once the stop is visited.
	From, To *int
	// VisitedAt is when the driver came, if they said.
	VisitedAt *int
	// Position is where the driver is, only while they are on the way and near.
	Position *Position
	Title    string
	Info     []Field
	// Photos are the ids of the proofs to show.
	Photos []int64
	Notes  []string
	// Expired is set once the details are hidden for good.
	Expired bool
}

// FindStop is the index of the stop that has that tracking number, without telling upper from lower case.
func (r Route) FindStop(number string) int {
	number = strings.TrimSpace(number)
	if number == "" {
		return -1
	}
	return slices.IndexFunc(r.Destinations, func(d Destination) bool {
		return !d.IsDepot && strings.EqualFold(d.TrackingNumber, number)
	})
}

// TrackStatus is what the page says of a stop.
func (r Route) TrackStatus(stop int) string {
	switch d := r.Destinations[stop]; {
	case d.VisitStatus == Done:
		return TrackDone
	case d.Reported() || r.Status == Completed:
		return TrackNotDelivered
	case r.Status == Started || r.Status == Paused:
		return TrackOnItsWay
	}
	return TrackPreparing
}

// predictedArrival moves the planned arrival by how late the driver was at the last stop before it that they reported.
func (r Route) predictedArrival(stop int, planned []int) int {
	for i := stop - 1; i >= 0; i-- {
		if at := r.Destinations[i].ArrivedAt; at != nil {
			return planned[stop] + *at - planned[i]
		}
	}
	return planned[stop]
}

// Portal is what the page shows of the stop with this index at this moment; position is the driver's last one.
func (r Route) Portal(stop int, page TrackingPage, now time.Time, position *Position) Tracked {
	d := r.Destinations[stop]
	day, err := time.ParseInLocation(time.DateOnly, r.Date, now.Location())
	if err != nil {
		day = now
	}
	nowMin := int(now.Sub(day) / time.Minute)
	t := Tracked{Number: d.TrackingNumber, Status: r.TrackStatus(stop), Date: r.Date, Logo: page.LogoURL, VisitedAt: d.ArrivedAt, Address: d.Address}
	lat, lng := d.Lat, d.Lng
	t.Lat, t.Lng = &lat, &lng
	if page.HideAddress {
		t.Address, t.Lat, t.Lng = "", nil, nil
	}
	since := func(hours int) bool {
		return hours > 0 && d.ArrivedAt != nil && nowMin-*d.ArrivedAt >= hours*60
	}
	if t.Status == TrackDone || t.Status == TrackNotDelivered {
		if since(page.HideAddressHours) {
			t.Address, t.Lat, t.Lng = "", nil, nil
		}
		if since(page.ExpireHours) {
			return Tracked{Number: t.Number, Status: t.Status, Date: t.Date, Logo: t.Logo, VisitedAt: t.VisitedAt, Expired: true}
		}
	}
	if !page.HideDriverName && r.Driver != nil {
		t.Driver = *r.Driver
	}
	t.Phone = page.Phone
	if t.Status == TrackPreparing || t.Status == TrackOnItsWay {
		planned := BuildSchedule(r).Arrivals
		eta := planned[stop]
		if page.Source() == ETAPredicted {
			eta = r.predictedArrival(stop, planned)
			if t.Status == TrackOnItsWay && r.Date == now.Format(time.DateOnly) {
				eta = max(eta, nowMin)
			}
		}
		to := eta + page.ETAPadding
		t.From, t.To = &eta, &to
		if t.Status == TrackOnItsWay && position != nil && (page.DriverWithin == 0 || eta-nowMin <= page.DriverWithin) {
			t.Position = position
		}
	}
	t.Title = page.OrderTitle
	for _, f := range page.OrderFields {
		if v := d.orderField(f); v != "" {
			label := orderFieldLabels[f]
			if name, ok := strings.CutPrefix(f, customPrefix); ok {
				label = name
			}
			t.Info = append(t.Info, Field{label, v})
		}
	}
	var photos []int64
	for _, p := range d.Proofs {
		if p.Kind == Photo {
			photos = append(photos, p.ID)
		}
	}
	switch mode := page.GalleryMode(); {
	case len(photos) == 0 || mode == GalleryOff:
	case mode == GalleryFirst:
		t.Photos = photos[:1]
	case mode == GalleryLast:
		t.Photos = photos[len(photos)-1:]
	default:
		t.Photos = photos
	}
	if page.ShowNotes {
		for _, n := range d.Notes {
			t.Notes = append(t.Notes, n.Text)
		}
	}
	return t
}

func (d Destination) orderField(name string) string {
	switch name {
	case "order_no":
		return d.OrderNo
	case "invoice_no":
		return d.InvoiceNo
	case "reference_no":
		return d.ReferenceNo
	case "customer_name":
		return d.CustomerName
	case "alias":
		return d.Alias
	case "service_type":
		return d.ServiceType
	case "pieces":
		return positive(d.Pieces)
	case "weight":
		return positive(d.Weight)
	case "cube":
		return positive(d.Cube)
	}
	if custom, ok := strings.CutPrefix(name, customPrefix); ok {
		for _, f := range d.Custom {
			if f.Name == custom {
				return f.Value
			}
		}
	}
	return ""
}

func positive(v float64) string {
	if v <= 0 {
		return ""
	}
	return strconv.FormatFloat(v, 'f', -1, 64)
}
