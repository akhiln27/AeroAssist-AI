
let analyticsData = null;
let chatBusy = false;

// Navigation

function showPage(page, button) {
    document.querySelectorAll(".page").forEach(section => {
        section.classList.remove("active");
    });

    document.querySelectorAll(".nav-btn").forEach(btn => {
        btn.classList.remove("active");
    });

    document.getElementById(page).classList.add("active");

    if (button) {
        button.classList.add("active");
    } else {
        const pages = ["dashboard", "flights", "airports", "analytics", "assistant"];
        document.querySelectorAll(".nav-btn")[pages.indexOf(page)].classList.add("active");
    }

    if (page === "analytics") {
        loadAnalytics();
    }

    if (page === "dashboard" && analyticsData) {
        drawDashboardCharts();
    }

    window.scrollTo(0, 0);
}


// API communication

async function api(url, data = null) {
    const options = data === null ? {} : {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(data)
    };

    const response = await fetch(url, options);
    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.error || "Request failed");
    }

    return result;
}


// Escape text before adding it to HTML

function escapeHTML(value) {
    return String(value ?? "N/A").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}


// Generate tables

function makeTable(rows) {
    if (!rows || rows.length === 0) {
        return "<p>No matching historical records found.</p>";
    }

    const columns = Object.keys(rows[0]);

    let html = '<div class="table-wrap"><table><thead><tr>';

    columns.forEach(column => {
        html += `<th>${escapeHTML(column.replaceAll("_", " "))}</th>`;
    });

    html += "</tr></thead><tbody>";

    rows.forEach(row => {
        html += "<tr>";

        columns.forEach(column => {
            const value = row[column];

            if (column === "Risk Level" &&
                ["Low", "Moderate", "High"].includes(value)) {

                html += `<td><span class="risk ${value.toLowerCase()}">${value}</span></td>`;

            } else if (typeof value === "number") {

                html += `<td>${value.toLocaleString(undefined, {
                    maximumFractionDigits: 2
                })}</td>`;

            } else {

                html += `<td>${escapeHTML(value)}</td>`;
            }
        });

        html += "</tr>";
    });

    return html + "</tbody></table></div>";
}


// Dashboard

async function loadDashboard() {
    try {
        const data = await api("/api/dashboard");

        const stats = [
            ["Flight Records", data.total_flights.toLocaleString()],
            ["Airlines", data.airlines],
            ["Unique Routes", data.routes.toLocaleString()],
            ["Airports Covered", data.airports],
            ["Arrival Delay Rate", data.delay_rate + "%"],
            ["Cancellation Rate", data.cancellation_rate + "%"],
            ["Average Arrival Delay", data.average_delay + " min"],
            ["Model Accuracy", data.model_accuracy + "%"]
        ];

        document.getElementById("dashboard-stats").innerHTML =
            stats.map(item => `
                <div class="stat-card">
                    <p>${escapeHTML(item[0])}</p>
                    <h2>${escapeHTML(item[1])}</h2>
                </div>
            `).join("");

        document.getElementById("model-summary").innerHTML = `
            <p><strong>Selected Model:</strong> ${escapeHTML(data.best_model)}</p>
            <p><strong>Accuracy:</strong> ${data.model_accuracy}%</p>
            <p>The model estimates arrival delay risk using airline, airport,
            scheduled departure time and flight characteristics.</p>
            <p class="notice">AI risk scores are experimental estimates,
            not calibrated probabilities or guaranteed outcomes.</p>
        `;

        analyticsData = await api("/api/analytics");
        drawDashboardCharts();

    } catch (error) {
        document.getElementById("dashboard-stats").textContent = error.message;
    }
}


// Chart functions

function barChart(id, x, y, label) {
    Plotly.newPlot(id, [{
        x: x,
        y: y,
        type: "bar",
        marker: {color: "#2563eb"}
    }], {
        height: 330,
        margin: {t: 15, b: 110, l: 55, r: 15},
        yaxis: {title: label},
        xaxis: {tickangle: -45},
        font: {size: 11},
        paper_bgcolor: "white",
        plot_bgcolor: "white"
    }, {
        responsive: true,
        displayModeBar: false
    });
}

function lineChart(id, x, y) {
    Plotly.newPlot(id, [{
        x: x,
        y: y,
        type: "scatter",
        mode: "lines+markers",
        line: {color: "#2563eb", width: 3}
    }], {
        height: 330,
        margin: {t: 15, b: 55, l: 55, r: 15},
        xaxis: {title: "Scheduled Departure Hour"},
        yaxis: {title: "Delay Rate (%)"}
    }, {
        responsive: true,
        displayModeBar: false
    });
}

function drawDashboardCharts() {
    if (!analyticsData) return;

    barChart(
        "dashboard-airline-chart",
        analyticsData.airlines.map(row => row.Airline),
        analyticsData.airlines.map(row => row.Delay_Rate),
        "Delay Rate (%)"
    );

    lineChart(
        "dashboard-hour-chart",
        analyticsData.hourly.map(row => row.DepartureHour),
        analyticsData.hourly.map(row => row.Delay_Rate)
    );
}


// Flight search

document.getElementById("flight-form").addEventListener("submit", async event => {
    event.preventDefault();

    const output = document.getElementById("flight-results");

    output.innerHTML = '<p class="loading">Analyzing flight options...</p>';

    try {
        const result = await api("/api/flights", {
            origin: document.getElementById("origin").value,
            destination: document.getElementById("destination").value,
            date: document.getElementById("travel-date").value
        });

        output.innerHTML = `
            <div class="panel">
                <h2>AI-Recommended Historical Flight Options</h2>
                <p class="notice">Risk scores range from 0 to 100.
                Lower scores indicate lower estimated delay risk.</p>
                ${makeTable(result.recommendations)}
            </div>

            <div class="panel">
                <h2>Airline Comparison</h2>
                ${makeTable(result.airlines)}
            </div>

            <div class="panel">
                <h2>Historical Departure Time Comparison</h2>
                ${makeTable(result.departure_times)}
            </div>
        `;

    } catch (error) {
        output.textContent = error.message;
    }
});


// Airport search

document.getElementById("airport-form").addEventListener("submit", async event => {
    event.preventDefault();

    const output = document.getElementById("airport-results");

    document.getElementById("airport-profile").innerHTML = "";
    output.innerHTML = '<p class="loading">Searching airports...</p>';

    try {
        const rows = await api("/api/airports", {
            query: document.getElementById("airport-query").value
        });

        output.innerHTML = "";

        if (!rows.length) {
            output.textContent = "No airports found.";
            return;
        }

        const panel = document.createElement("div");
        panel.className = "panel";

        rows.forEach(row => {
            const card = document.createElement("div");
            card.className = "airport-card";

            card.innerHTML = `
                <div>
                    <h3>${escapeHTML(row.iata_code)} — ${escapeHTML(row.name)}</h3>
                    <p>${escapeHTML(row.municipality)}, ${escapeHTML(row.iso_country)}</p>
                </div>
            `;

            const button = document.createElement("button");
            button.textContent = "View Profile";
            button.onclick = () => loadAirport(row.iata_code);

            card.appendChild(button);
            panel.appendChild(card);
        });

        output.appendChild(panel);

    } catch (error) {
        output.textContent = error.message;
    }
});


// Airport profile

async function loadAirport(code) {
    const output = document.getElementById("airport-profile");

    output.innerHTML = '<p class="loading">Loading airport profile...</p>';

    try {
        const result = await api("/api/airport/" + encodeURIComponent(code));
        const profile = result.profile;

        if (profile.Error) {
            output.textContent = profile.Error;
            return;
        }

        const details = Object.entries(profile).map(([key, value]) => `
            <div class="profile-item">
                <small>${escapeHTML(key)}</small>
                <strong>${escapeHTML(value)}</strong>
            </div>
        `).join("");

        output.innerHTML = `
            <div class="panel">
                <h2>${escapeHTML(profile.Airport)} (${escapeHTML(code)})</h2>
                <div class="profile-grid">${details}</div>
                <p class="notice">Flight statistics cover July–September 2026.
                Airports outside the flight dataset may have no performance data.</p>
            </div>

            <div class="panel">
                <h2>Popular Historical Destinations</h2>
                ${makeTable(result.destinations)}
            </div>
        `;

        output.scrollIntoView({behavior: "smooth"});

    } catch (error) {
        output.textContent = error.message;
    }
}


// Analytics page

async function loadAnalytics() {
    try {
        if (!analyticsData) {
            analyticsData = await api("/api/analytics");
        }

        const data = analyticsData;

        barChart(
            "airline-chart",
            data.airlines.map(row => row.Airline),
            data.airlines.map(row => row.Delay_Rate),
            "Delay Rate (%)"
        );

        lineChart(
            "hour-chart",
            data.hourly.map(row => row.DepartureHour),
            data.hourly.map(row => row.Delay_Rate)
        );

        barChart(
            "airport-chart",
            data.airports.map(row => row.Origin),
            data.airports.map(row => row.Total_Flights),
            "Flight Records"
        );

        barChart(
            "model-chart",
            data.models.map(row => row.Model),
            data.models.map(row => row["ROC AUC"]),
            "ROC AUC"
        );

        document.getElementById("route-table").innerHTML =
            makeTable(data.routes);

    } catch (error) {
        document.getElementById("route-table").textContent = error.message;
    }
}


// AI chatbot

function addMessage(text, type) {
    const messages = document.getElementById("chat-messages");

    const message = document.createElement("div");
    message.className = "message " + type;
    message.textContent = text;

    messages.appendChild(message);
    messages.scrollTop = messages.scrollHeight;

    return message;
}

async function askQuestion(question) {
    if (!question.trim() || chatBusy) return;

    chatBusy = true;

    addMessage(question, "user");

    const loading = addMessage(
        "Analyzing historical flight data...",
        "bot"
    );

    try {
        const result = await api("/api/chat", {
            question: question
        });

        loading.textContent = result.response;

    } catch (error) {
        loading.textContent = "Unable to retrieve an answer. Please try again.";
    } finally {
        chatBusy = false;
    }

    const messages = document.getElementById("chat-messages");
    messages.scrollTop = messages.scrollHeight;
}

document.getElementById("chat-form").addEventListener("submit", event => {
    event.preventDefault();

    const input = document.getElementById("chat-input");
    const question = input.value;

    input.value = "";
    askQuestion(question);
});


// Initialize website

document.getElementById("travel-date").value =
    new Date().toISOString().split("T")[0];

loadDashboard();
