export interface Flagship {
  slug: string;
  title: string;
  prompt: string;
  blurb: string;
  titleJa: string;
  blurbJa: string;
  titleHi: string;
  blurbHi: string;
  art: "lab" | "shop" | "city" | "table" | "room" | "habitat" | "paths";
  program: string;
}

const projectile = `root = World("Projectile motion", "understand", [lab], stage, [launch, planet], [range, peak, airtime, speedNow, heights], [explain, predict, tryMoon, try45, tryAir, tryCliff, tryPumpkin, reality], "Teach me projectile motion like I'm in class 11.")
$angle = 40
$speed = 18
$height = 0
$g = 9.81
$air = false
$thing = "Cricket ball"
lab = Motion("lab", 60, $g, [ball], $air ? "quadratic" : "none")
ball = Body("ball", $thing == "Football" ? 0.43 : $thing == "Pumpkin" ? 5 : $thing == "Bowling ball" ? 7.2 : 0.16, $thing == "Football" ? 0.11 : $thing == "Pumpkin" ? 0.185 : $thing == "Bowling ball" ? 0.109 : 0.036, 0, $height, $speed, $angle, "vermilion")
stage = Lab("lab", "ball", true, 30)
launch = Group("Launch", [angleS, speedS, heightS])
angleS = Slider("Angle", $angle, 0, 90, 1, "°", [Mark(45, "45°")], "Measured up from the ground.")
speedS = Slider("Speed", $speed, 1, 40, 0.5, "m/s")
heightS = Slider("Launch height", $height, 0, 30, 0.5, "m")
planet = Group("World", [gS, airT, thingC])
thingC = Choice("What you throw", $thing, ["Cricket ball", "Football", "Pumpkin", "Bowling ball"], "Mass and size only matter when air resistance is on.")
gS = Slider("Gravity", $g, 1, 25, 0.01, "m/s²", [Mark(1.62, "Moon"), Mark(3.71, "Mars"), Mark(9.81, "Earth"), Mark(24.79, "Jupiter")])
airT = Toggle("Air resistance", $air, "Sea-level air pushing on the thing you throw.")
range = Readout("Range", "lab.ball.range", "m", "now", "number", 2)
peak = Readout("Highest point", "lab.ball.peak", "m", "now", "number", 2)
airtime = Readout("Time in the air", "lab.ball.flightTime", "s", "now", "number", 2)
speedNow = Readout("Speed right now", "lab.ball.speed", "m/s", "now", "number", 1)
heights = Chart("Height over time", ["lab.ball.height"], "m")
explain = Explain("Two motions at once", "Sideways, nothing pushes the ball, so it keeps the same sideways speed the whole flight. Upwards, gravity takes away 9.81 m/s of speed every second until the ball stops rising and falls back. The time it spends in the air is set only by the upward part; the distance it travels is that time multiplied by the sideways speed. That is why 45° goes farthest on flat ground: it balances time in the air against sideways speed.")
predict = Challenge("At 40° and 18 m/s on Earth, how far will the ball land?", "lab.ball.range", "end", "m", 0.1)
tryMoon = Suggest("Launch it on the Moon", @Set($g, 1.62))
try45 = Suggest("Try the angle that goes farthest", @Set($angle, 45))
tryAir = Suggest("Switch on air resistance and launch at 35 m/s", Action([@Set($air, true), @Set($speed, 35)]))
tryCliff = Suggest("Launch from a 20 m cliff", @Set($height, 20))
tryPumpkin = Suggest("Throw a football at 30 m/s with air on", Action([@Set($air, true), @Set($speed, 30), @Set($thing, "Football")]))
reality = RealityCheck(["x = v·cos θ · t", "y = h + v·sin θ · t − ½·g·t²", "Range on flat ground without air: R = v²·sin 2θ / g", "With air: drag = ½·ρ·C_d·A·v², opposite to the motion"], [Assumption("The ball is a point on flat ground"), Assumption("Gravity is the same everywhere along the path"), Assumption("With air on: sea-level air density 1.225 kg/m³ and drag coefficient 0.47 for a sphere"), Assumption("Typical sizes: cricket ball 160 g, 7.2 cm; football 430 g, 22 cm; pumpkin 5 kg, 37 cm; bowling ball 7.2 kg, 21.8 cm")], [Source("NCERT Physics Part I, Class 11, chapter Motion in a Plane"), Source("PhET Projectile Motion model description", "https://github.com/phetsims/projectile-motion/blob/main/doc/model.md")], ["Ignores wind, spin and lift", "Holds the drag coefficient constant at every speed"])`;

const coffee = `root = World("Your coffee shop, month by month", "rehearse", [shop], stage, [money, cafe, risks], [cashNow, lowest, survives, cashChart, month, spread, drivers], [explain, predict, tryPrice, tryStaff, tryRival, reality], "I have ₹5 lakh. Can I survive running a coffee shop?")
$savings = 500000
$price = 180
$footfall = 90
$rent = 70000
$staff = 3
$rival = false
$breakdown = true
shop = Model("shop", "Months", 24, [cash, savings, setup, price, unitCost, baseDemand, elasticity, ramp, rivalFactor, noise, demand, staffV, capacity, cups, wage, baseRent, monthlyRent, other, salesShare, revenue, ingredients, salesCosts, rentF, wages, otherF, profit, repair], 0.25, 7)
cash = Stock("Cash", "[Savings] - [Setup cost]", "₹")
savings = Variable("Savings", $savings, "₹")
setup = Variable("Setup cost", 280000, "₹", Estimated("Espresso machine, grinder, furniture and rent deposit for a small café. A rough estimate; quotes vary widely by city."))
price = Variable("Price", $price, "₹")
unitCost = Variable("Unit cost", 55, "₹", Estimated("Beans, milk, cup and lid for one cappuccino at wholesale prices. An estimate for illustration."))
baseDemand = Variable("Base demand", $footfall, "cups/day")
elasticity = Variable("Elasticity", 1.3, "", Estimated("How strongly sales fall when the price rises: 1.3 means 1% dearer sells about 1.3% fewer cups. Assumed, not measured."))
ramp = Variable("Ramp", "Min(1, 0.4 + 0.1 * Months())", "", Derived("Starts at 40% of steady demand and adds 10 points a month, reaching 100% after six months"))
rivalFactor = Variable("Rival factor", $rival ? 0.78 : 1, "", Estimated("A rival café nearby from month 9 takes about a fifth of your customers. Assumed."))
noise = Variable("Luck", "RandNormal(1, 0.06)", "", Estimated("Day-to-day ups and downs of about 6%"))
demand = Variable("Demand", "[Base demand] * ([Price] / 180) ^ (-[Elasticity]) * [Ramp] * IfThenElse(Months() >= 9, [Rival factor], 1) * [Luck]", "cups/day")
staffV = Variable("Staff", $staff, "people")
capacity = Variable("Capacity", "[Staff] * 110", "cups/day", Estimated("One barista can make about 110 drinks in a 10-hour day."))
cups = Variable("Cups sold", "Min([Demand], [Capacity]) * 30", "cups/month")
wage = Variable("Wage", 20000, "₹/month", Estimated("A barista's monthly pay in a large Indian city. An estimate."))
baseRent = Variable("Base rent", $rent, "₹/month")
monthlyRent = Variable("Monthly rent", "IfThenElse(Months() >= 12, [Base rent] * 1.1, [Base rent])", "₹/month", Derived("Rent rises 10% at the one-year renewal"))
other = Variable("Other costs", 40000, "₹/month", Estimated("Electricity, water, internet, licences, accounting and small repairs. An estimate."))
salesShare = Variable("Sales-linked costs", 0.18, "of sales", Estimated("Delivery-app commission, card fees, wastage, packaging and marketing, taken together as a share of sales. Assumed."))
revenue = Flow("Revenue", null, "Cash", "[Cups sold] * [Price]", "₹/month")
ingredients = Flow("Ingredients", "Cash", null, "[Cups sold] * [Unit cost]", "₹/month")
salesCosts = Flow("Commissions and wastage", "Cash", null, "[Revenue] * [Sales-linked costs]", "₹/month")
rentF = Flow("Rent", "Cash", null, "[Monthly rent]", "₹/month")
wages = Flow("Wages", "Cash", null, "[Staff] * [Wage]", "₹/month")
otherF = Flow("Other", "Cash", null, "[Other costs]", "₹/month")
profit = Variable("Profit", "[Revenue] - [Ingredients] - [Commissions and wastage] - [Rent] - [Wages] - [Other]", "₹/month")
repair = Event("Machine breaks down", "at", $breakdown ? 15 : 999, "[Cash] <- [Cash] - 45000")
stage = Shop("shop", "cafe", "shop.Demand", "shop.Cash", null, "shop.Staff")
money = Group("Money", [Slider("Savings", $savings, 200000, 1500000, 10000, "₹"), Slider("Rent", $rent, 20000, 200000, 1000, "₹/month")])
cafe = Group("The café", [Slider("Price per cup", $price, 80, 400, 5, "₹"), Slider("Cups a day once known, at ₹180", $footfall, 20, 300, 5, "cups"), Slider("Baristas", $staff, 1, 6, 1, "")])
risks = Group("What could happen", [Toggle("A rival opens nearby in month 9", $rival), Toggle("The espresso machine breaks in month 15", $breakdown)])
cashNow = Readout("Cash in the bank", "shop.Cash", "₹")
lowest = Readout("Lowest point", "shop.Cash", "₹", "low")
survives = Status("Two years", "shop.Cash", ">", 0, "Cash never runs out", "Runs out of cash", "low")
cashChart = Chart("Cash in the bank", ["shop.Cash"], "₹", "area")
month = Ledger("This month", [Row("Revenue", "shop.Revenue", "money", "₹"), Row("Ingredients", "shop.Ingredients", "money", "₹"), Row("Commissions and wastage", "shop.Commissions and wastage", "money", "₹"), Row("Rent", "shop.Rent", "money", "₹"), Row("Wages", "shop.Wages", "money", "₹"), Row("Other", "shop.Other", "money", "₹"), Row("Profit", "shop.Profit", "money", "₹")])
spread = Spread("Cash after 24 months across 200 versions of luck", "shop.Cash", 200, 0, "₹")
drivers = Causes("shop")
explain = Explain("Why most cafés struggle in year one", "Your costs arrive on day one, your customers do not. Rent, wages and bills are fixed every month, while sales start low and build as people discover you. The question is whether your savings last until monthly profit turns positive. Price matters twice: a higher price earns more per cup but sells fewer cups, and staff matter because one barista can only make so many drinks.")
predict = Challenge("With these settings, how much cash will you have after 24 months?", "shop.Cash", "end", "₹", 0.2)
tryPrice = Suggest("Charge ₹220 a cup", @Set($price, 220))
tryStaff = Suggest("Hire a fourth barista", @Set($staff, 4))
tryRival = Suggest("A rival opens nearby", @Set($rival, true))
reality = RealityCheck(["Cups sold = min(demand, capacity) × 30", "Demand = base × (price ÷ 180)^−elasticity × ramp × rival × luck", "Cash change each month = revenue − ingredients − commissions − rent − wages − other"], [Assumption("Every cup is a cappuccino at one price"), Assumption("You draw no salary for yourself"), Assumption("No loans, taxes or GST are modelled")], [], ["Does not know your street, your coffee or your landlord", "Demand numbers are assumptions until replaced with local data"])`;

const transit = `root = World("A city with free public transport", "experiment", [city], stage, [policy, network], [riders, cars, subsidy, air, share, budget], [explain, predict, tryFree, tryTrains, reality], "What happens to a city if public transport becomes free?")
$fare = 30
$trains = 6
$switchiness = 0.04
city = Model("city", "Months", 36, [transitS, carS, trips, fare, lines, capacity, crowding, pull, switchIn, giveUp, toTransit, toCar, costPerLine, farebox, opCost, subsidyV, emissions, roadCap, congestion], 0.1, 3)
transitS = Stock("Transit trips", 350, "thousand/day", Estimated("A city of about 2 million people with a modest metro and bus network. Illustrative starting point."))
carS = Stock("Car trips", 650, "thousand/day", Estimated("Illustrative starting split of motorised trips"))
trips = Variable("Total trips", "[Transit trips] + [Car trips]", "thousand/day")
fare = Variable("Fare", $fare, "₹/trip")
lines = Variable("Lines", $trains, "")
capacity = Variable("Capacity", "[Lines] * 90", "thousand/day", Estimated("Each line carries about 90 thousand trips a day before trains are full"))
crowding = Variable("Crowding", "[Transit trips] / [Capacity]", "")
pull = Variable("Pull to transit", "Exp(-[Fare] / 45) * IfThenElse([Crowding] > 1, 1 / [Crowding] ^ 2, 1)", "", Estimated("Cheaper fares attract riders, crowded trains push them away. The shape is assumed."))
switchIn = Variable("Switch in", $switchiness, "per month")
giveUp = Variable("Give-up rate", 0.058, "per month", Estimated("Chosen so today's split of trips is stable at today's fare. Riders give up faster when trains are overcrowded."))
toTransit = Flow("Drivers switching", "Car trips", "Transit trips", "[Car trips] * [Switch in] * [Pull to transit]", "thousand/day per month")
toCar = Flow("Riders switching back", "Transit trips", "Car trips", "[Transit trips] * ([Give-up rate] * (1 - [Pull to transit]) + 0.01) * IfThenElse([Crowding] > 1, [Crowding] ^ 2, 1)", "thousand/day per month")
costPerLine = Variable("Cost per line", 95000000, "₹/month", Estimated("Operating cost of one line including staff, power and maintenance. An estimate."))
farebox = Variable("Fare income", "[Transit trips] * 1000 * [Fare] * 30", "₹/month")
opCost = Variable("Operating cost", "[Lines] * [Cost per line]", "₹/month")
subsidyV = Variable("Subsidy needed", "[Operating cost] - [Fare income]", "₹/month")
emissions = Variable("CO₂ from cars", "[Car trips] * 1000 * 2.1", "kg/day", Estimated("About 2.1 kg of CO₂ for an average urban car trip"))
roadCap = Variable("Road capacity", 700, "thousand/day", Estimated("Car trips the roads carry before jams build"))
congestion = Variable("Congestion", "[Car trips] / [Road capacity]", "")
stage = City("city", "city.Transit trips", "city.Car trips", "city.Transit trips", "city.CO₂ from cars")
policy = Group("Policy", [Slider("Fare", $fare, 0, 80, 1, "₹/trip", [Mark(0, "Free"), Mark(30, "Today")])])
network = Group("Network", [Slider("Lines running", $trains, 2, 16, 1, ""), Slider("How readily drivers switch", $switchiness, 0.005, 0.12, 0.005, "/month", null, "Share of car trips that try transit each month when it looks good.")])
riders = Readout("Transit trips", "city.Transit trips", "thousand/day")
cars = Readout("Car trips", "city.Car trips", "thousand/day")
subsidy = Readout("Subsidy needed", "city.Subsidy needed", "₹/month", "now", "money")
air = Readout("CO₂ from cars", "city.CO₂ from cars", "kg/day", "now", "number")
share = Chart("Trips per day", ["city.Transit trips", "city.Car trips"], "thousand")
budget = Chart("Crowding on trains", ["city.Crowding"], "")
explain = Explain("Free fares fill trains, not roads, unless there is room", "Making transit free pulls drivers onto trains. That cuts cars, jams and emissions, but only while there is spare capacity. Once trains are full, crowding pushes people back to cars, and the city pays the whole operating cost with no fare income. Try free fares with the network you have, then with more lines.")
predict = Challenge("With free fares and today's 6 lines, how many car trips a day will remain after 3 years (thousands)?", "city.Car trips", "end", "thousand/day", 0.15)
tryFree = Suggest("Make transit free", @Set($fare, 0))
tryTrains = Suggest("Free fares and 12 lines", Action([@Set($fare, 0), @Set($trains, 12)]))
reality = RealityCheck(["Drivers switching = car trips × switch rate × pull", "Pull = e^(−fare/45) × crowding penalty", "Subsidy = lines × cost per line − fare income"], [Assumption("Total trips stay the same; free fares do not create new trips"), Assumption("Everyone who switches makes the same trips")], [], ["Real cities differ in distances, income and land use", "Does not model new trips induced by free fares, which can be large"])`;

const dilemma = `root = World("The prisoner's dilemma", "understand", [pd], stage, [players, game], [yours, theirs, scores, coop, ranking], [explain, predict, tryGrim, tryNoise, tryLong, reality], "I want to understand the prisoner's dilemma.")
$strategy = "tit-for-tat"
$rival = "always-defect"
$rounds = 20
$noise = 0
pd = Game("pd", ["Cooperate", "Defect"], [3, 3], [0, 5], [5, 0], [1, 1], $rounds, [Player("You", $strategy), Player("Rival", $rival)], $noise, ["tit-for-tat", "always-defect", "always-cooperate", "grim", "pavlov", "generous-tit-for-tat", "suspicious-tit-for-tat", "tit-for-two-tats", "majority", "random"])
stage = Tabletop("pd")
players = Group("Players", [Choice("Your strategy", $strategy, ["tit-for-tat", "always-cooperate", "always-defect", "grim", "pavlov", "generous-tit-for-tat"]), Choice("Rival's strategy", $rival, ["always-defect", "tit-for-tat", "always-cooperate", "grim", "pavlov", "random"])])
game = Group("The game", [Slider("Rounds", $rounds, 1, 200, 1, ""), Slider("Mistakes", $noise, 0, 0.3, 0.01, "", null, "Chance a player's move comes out wrong.")])
yours = Readout("Your score", "pd.You.score", "points")
theirs = Readout("Rival's score", "pd.Rival.score", "points")
scores = Chart("Scores over the rounds", ["pd.You.score", "pd.Rival.score"], "points")
coop = Chart("How much both cooperate", ["pd.cooperation"], "", "step")
ranking = Ranking("A tournament of ten strategies", "pd")
explain = Explain("Why betrayal wins one round but loses a long game", "In a single round, defecting always pays more, whatever the other player does. But when you meet again and again, a defector earns only 1 point a round once trust is gone, while two cooperators earn 3 each. Strategies that start nice, punish betrayal and forgive quickly tend to win long tournaments.")
predict = Challenge("Over 20 rounds, tit-for-tat against always-defect: what will your score be?", "pd.You.score", "end", "points", 0.05)
tryGrim = Suggest("Play grim against pavlov", Action([@Set($strategy, "grim"), @Set($rival, "pavlov")]))
tryNoise = Suggest("Add 5% mistakes to tit-for-tat vs tit-for-tat", Action([@Set($strategy, "tit-for-tat"), @Set($rival, "tit-for-tat"), @Set($noise, 0.05), @Set($rounds, 100)]))
tryLong = Suggest("Play 200 rounds", @Set($rounds, 200))
reality = RealityCheck(["Both cooperate: 3 each. Both defect: 1 each.", "One defects: defector 5, cooperator 0", "Tournament: every strategy plays every other once, totals compared"], [Assumption("Players only see past moves, not intentions"), Assumption("Payoffs stay the same every round")], [Source("Robert Axelrod, The Evolution of Cooperation (1984)")], ["Real people care about fairness and reputation beyond points"])`;

const interview = `root = World("Product manager interview rehearsal", "rehearse", [room], stage, [setup], [], [explain, reality], "I have a product manager interview at a startup tomorrow.")
$style = "friendly but probing"
$focus = "product sense"
room = Conversation("room", "Asha, Head of Product at a 60-person Bengaluru fintech startup. She is " + $style + ", asks one question at a time, follows up on vague answers, and pushes for numbers and trade-offs.", "Head of Product, interviewing for an Associate Product Manager role", "Practise a 20-minute product manager interview focused on " + $focus + ".", [Criterion("Structure", "States a clear approach before diving in"), Criterion("User focus", "Names a specific user and their problem"), Criterion("Metrics", "Picks measurable success metrics and explains why"), Criterion("Trade-offs", "Weighs options and says what they would not do")], "Thanks for coming in. Let's start simple: tell me about a product you use every day that you think could be better, and how you would improve it.", 20)
stage = Room("room")
setup = Group("Interviewer", [Choice("Style", $style, ["friendly but probing", "tough and fast", "quiet and hard to read"]), Choice("Focus", $focus, ["product sense", "analytics and metrics", "prioritisation", "behavioural questions"])])
explain = Explain("How to use this room", "Answer as you would in the real interview. After each answer you get a score on four things interviewers look for, and a tip. Speak or type. Change the interviewer's style to rehearse a harder room.")
reality = RealityCheck([], [Assumption("The interviewer is an AI character playing a role, not a real hiring manager"), Assumption("Scores follow the four criteria shown, not any company's real rubric")], [], ["Cannot know the questions a specific company will ask", "Feedback is a rehearsal aid, not a hiring prediction"])`;

const ecosystem = `root = World("Rabbits, foxes and grass", "experiment", [eco], stage, [animals], [rabbits, foxes, grass, pops, drivers], [explain, predict, tryNoFoxes, tryMoreFoxes, reality], "What happens to an ecosystem if all the predators disappear?")
$foxes = 40
$rabbitGrowth = 0.6
$hunt = 0.0025
eco = Model("eco", "Years", 30, [R, F, growth, hunt, foxBirth, foxDeath, K, births, eaten, fBirths, fDeaths, grassV], 0.02, 1)
R = Stock("Rabbits", 500, "rabbits", Estimated("Starting population for a 10 km² meadow. Illustrative."), true)
F = Stock("Foxes", $foxes, "foxes", null, true)
growth = Variable("Rabbit growth", $rabbitGrowth, "per year")
hunt = Variable("Hunting success", $hunt, "per fox per rabbit per year")
foxBirth = Variable("Fox births per meal", 0.0008, "", Estimated("Fox kits raised per rabbit caught. Chosen so the cycle looks like classic predator–prey data."))
foxDeath = Variable("Fox death rate", 0.25, "per year", Estimated("Foxes live about four years in the wild"))
K = Variable("Meadow capacity", 2000, "rabbits", Estimated("The most rabbits the grass can feed"))
births = Flow("Rabbit births", null, "Rabbits", "[Rabbit growth] * [Rabbits] * (1 - [Rabbits] / [Meadow capacity])", "rabbits/year")
eaten = Flow("Rabbits eaten", "Rabbits", null, "[Hunting success] * [Rabbits] * [Foxes]", "rabbits/year")
fBirths = Flow("Fox births", null, "Foxes", "[Fox births per meal] * [Rabbits] * [Foxes]", "foxes/year")
fDeaths = Flow("Fox deaths", "Foxes", null, "[Fox death rate] * [Foxes]", "foxes/year")
grassV = Variable("Grass", "Max(0, 100 * (1 - [Rabbits] / 2600))", "% cover", Derived("Grass cover falls as rabbits graze"))
stage = Habitat("eco", [Species("Grass", "eco.Grass", "plant"), Species("Rabbits", "eco.Rabbits", "grazer"), Species("Foxes", "eco.Foxes", "predator")])
animals = Group("Animals", [Slider("Foxes at the start", $foxes, 0, 200, 1, "", [Mark(0, "None")]), Slider("Rabbit growth", $rabbitGrowth, 0.1, 1.5, 0.05, "/year"), Slider("Hunting success", $hunt, 0.0005, 0.006, 0.0001, "")])
rabbits = Readout("Rabbits", "eco.Rabbits", "", "now", "count")
foxes = Readout("Foxes", "eco.Foxes", "", "now", "count")
grass = Readout("Grass cover", "eco.Grass", "%", "now", "number", 0)
pops = Chart("Populations", ["eco.Rabbits", "eco.Foxes"], "animals")
drivers = Causes("eco")
explain = Explain("Predators keep the meadow in balance", "Foxes eat rabbits, so more rabbits feed more foxes, and more foxes then eat the rabbit numbers down, after which foxes starve back. This chase makes both populations rise and fall in waves. Without foxes, rabbits grow until the meadow cannot feed more, and the grass is grazed thin.")
predict = Challenge("With no foxes at all, how many rabbits will there be after 30 years?", "eco.Rabbits", "end", "rabbits", 0.05)
tryNoFoxes = Suggest("Remove every fox", @Set($foxes, 0))
tryMoreFoxes = Suggest("Start with 150 foxes", @Set($foxes, 150))
reality = RealityCheck(["Rabbit births = growth × R × (1 − R ÷ capacity)", "Rabbits eaten = hunting success × R × F", "Fox births = births per meal × R × F", "Fox deaths = death rate × F"], [Assumption("Animals are spread evenly over the meadow"), Assumption("No disease, weather or migration")], [Source("Lotka–Volterra predator–prey equations")], ["Real populations are noisy and affected by many species", "Numbers are illustrative, not from a measured meadow"])`;

const job = `root = World("Should I take the startup offer?", "rehearse", [choice], stage, [offer], [best, bestEv, stayEv], [explain, tryRisky, reality], "Should I leave my job for a startup offer?")
$pSuccess = 0.2
$equity = 4000000
$raise = 300000
choice = Decision("choice", "₹", [Option("start", "Take the offer?", "choice"), Option("startup", "Join the startup", "chance", "start"), Option("win", "Startup does well", "outcome", "startup", $pSuccess, $equity + $raise * 3), Option("ok", "Startup survives", "outcome", "startup", 0.45, $raise * 3), Option("fold", "Startup folds in year two", "outcome", "startup", 0.55 - $pSuccess, -400000), Option("stay", "Stay in my job", "chance", "start"), Option("promo", "Promoted in my job", "outcome", "stay", 0.4, 900000), Option("same", "Same role", "outcome", "stay", 0.6, 450000)])
stage = Paths("choice")
offer = Group("The offer", [Slider("Chance the startup does well", $pSuccess, 0, 0.55, 0.01, ""), Slider("Equity value if it does well", $equity, 0, 20000000, 100000, "₹"), Slider("Extra pay a year at the startup", $raise, -300000, 1000000, 10000, "₹")])
best = Readout("Expected gain if you join", "choice.startup.expected", "₹", "end", "money")
bestEv = Readout("Expected value of the best choice", "choice.start.expected", "₹", "end", "money")
stayEv = Readout("Expected gain if you stay", "choice.stay.expected", "₹", "end", "money")
explain = Explain("Expected value is not the whole story", "The tree multiplies each outcome by its chance and adds them up. A choice can win on expected value and still carry a real chance of losing money. Look at the worst branch as well as the average before you decide.")
tryRisky = Suggest("What if the odds were only 1 in 10?", @Set($pSuccess, 0.1))
reality = RealityCheck(["Expected value = Σ chance × outcome", "Best choice = the branch with the highest expected value"], [Assumption("Three years of extra pay are counted"), Assumption("Chances are your own estimates")], [], ["Money is not the only thing that matters in this choice"])`;

export const FLAGSHIPS: Flagship[] = [
  { slug: "projectile", title: "Launch a ball", prompt: "Teach me projectile motion like I'm in class 11.", blurb: "A paper laboratory for angles, speed and gravity.", titleHi: "गेंद फेंकें", blurbHi: "कोण, गति और गुरुत्व के लिए एक काग़ज़ी प्रयोगशाला।", titleJa: "ボールを投げる", blurbJa: "角度・速さ・重力をさわれる紙の実験室。", art: "lab", program: projectile },
  { slug: "coffee-shop", title: "Run a coffee shop", prompt: "I have ₹5 lakh. Can I survive running a coffee shop?", blurb: "Two years of rent, wages and customers.", titleHi: "कॉफ़ी की दुकान चलाएँ", blurbHi: "दो साल का किराया, वेतन और ग्राहक।", titleJa: "カフェを経営する", blurbJa: "家賃、給料、お客さんの2年間。", art: "shop", program: coffee },
  { slug: "free-transit", title: "Make transit free", prompt: "What happens to a city if public transport becomes free?", blurb: "Trains, cars, crowding and the city budget.", titleHi: "सार्वजनिक परिवहन मुफ़्त करें", blurbHi: "ट्रेनें, कारें, भीड़ और शहर का बजट।", titleJa: "公共交通を無料にする", blurbJa: "電車、車、混雑、そして市の予算。", art: "city", program: transit },
  { slug: "prisoners-dilemma", title: "Trust or betray", prompt: "I want to understand the prisoner's dilemma.", blurb: "Play strategies against each other, or play yourself.", titleHi: "भरोसा या धोखा", blurbHi: "रणनीतियों को आपस में खेलाएँ, या ख़ुद खेलें।", titleJa: "信じるか、裏切るか", blurbJa: "戦略どうしを戦わせるか、自分で遊ぶ。", art: "table", program: dilemma },
  { slug: "pm-interview", title: "Rehearse an interview", prompt: "I have a product manager interview at a startup tomorrow.", blurb: "An interviewer who follows up, with scores after each answer.", titleHi: "इंटरव्यू का अभ्यास", blurbHi: "सवाल दर सवाल पूछने वाला इंटरव्यूअर, हर जवाब पर अंक।", titleJa: "面接の予行演習", blurbJa: "深掘りしてくる面接官と、答えごとの採点。", art: "room", program: interview },
  { slug: "ecosystem", title: "Remove the predators", prompt: "What happens to an ecosystem if all the predators disappear?", blurb: "Rabbits, foxes and grass over thirty years.", titleHi: "शिकारी हटा दें", blurbHi: "तीस साल तक खरगोश, लोमड़ियाँ और घास।", titleJa: "捕食者がいなくなったら", blurbJa: "ウサギ、キツネ、草原の30年。", art: "habitat", program: ecosystem },
  { slug: "startup-offer", title: "Weigh a job offer", prompt: "Should I leave my job for a startup offer?", blurb: "Chances, outcomes and the expected value of each path.", titleHi: "नौकरी के ऑफ़र को तौलें", blurbHi: "हर रास्ते की संभावना, नतीजे और अपेक्षित मूल्य।", titleJa: "転職の誘いを考える", blurbJa: "それぞれの道の確率、結果、期待値。", art: "paths", program: job },
];

export function flagshipBySlug(slug: string): Flagship | undefined {
  return FLAGSHIPS.find((f) => f.slug === slug);
}
