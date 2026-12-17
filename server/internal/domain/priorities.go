package domain

// MaxPriority is the top of a slider of optimization fine-tuning, in percent.
const MaxPriority = 100

func (s Settings) tuned() bool {
	return s.PriorityDistance+s.PriorityTravel+s.PriorityWait > 0
}

// weigh is what a route costs under the priorities: its kilometres (turned into the minutes they take
// on average), its minutes on the road and its minutes of waiting, each as important as its slider says.
func (s Settings) weigh(km, travelMin, waitMin float64) float64 {
	return float64(s.PriorityDistance)*km*s.pace() + float64(s.PriorityTravel)*travelMin + float64(s.PriorityWait)*waitMin
}

// weighLeg is weigh for one leg, which has no waiting.
func (s Settings) weighLeg(km, min float64) float64 { return s.weigh(km, min, 0) }
