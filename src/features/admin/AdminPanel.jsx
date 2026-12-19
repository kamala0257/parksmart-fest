
import { useState } from 'react'
import './AdminPanel.css'

function AdminPanel({ locations, onUpdate, onBack }) {
  const [newLocation, setNewLocation] = useState({
    name: '',
    address: '',
    totalSlots: '',
    occupiedSlots: '',
    distance: '',
    lat: '',
    lng: ''
  })

  const totalSlots = locations.reduce(
    (sum, location) => sum + location.totalSlots, 0
  )

  const occupiedSlots = locations.reduce(
    (sum, location) => sum + location.occupiedSlots, 0
  )

  const availableSlots = totalSlots - occupiedSlots

  function changeOccupancy(id, amount) {
    const updatedLocations = locations.map(location => {
      if (location.id !== id) return location

      const nextOccupied = Math.max(
        0,
        Math.min(location.totalSlots, location.occupiedSlots + amount)
      )

      return {
        ...location,
        occupiedSlots: nextOccupied
      }
    })

    onUpdate(updatedLocations)
  }

  function handleInputChange(event) {
    const { name, value } = event.target

    setNewLocation(previous => ({
      ...previous,
      [name]: value
    }))
  }

  function handleAddLocation(event) {
    event.preventDefault()

    const total = Number(newLocation.totalSlots)
    const occupied = Number(newLocation.occupiedSlots)
    const lat = Number(newLocation.lat)
    const lng = Number(newLocation.lng)

    if (
      !newLocation.name.trim() ||
      !newLocation.address.trim() ||
      !newLocation.distance.trim() ||
      newLocation.totalSlots === '' ||
      newLocation.occupiedSlots === '' ||
      newLocation.lat === '' ||
      newLocation.lng === '' ||
      !Number.isInteger(total) ||
      !Number.isInteger(occupied) ||
      total <= 0 ||
      occupied < 0 ||
      occupied > total ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 || lat > 90 ||
      lng < -180 || lng > 180
    ) {
      alert('Please enter valid parking details.')
      return
    }

    const location = {
      id: Date.now(),
      name: newLocation.name.trim(),
      address: newLocation.address.trim(),
      totalSlots: total,
      occupiedSlots: occupied,
      distance: newLocation.distance.trim(),
      lat,
      lng
    }

    onUpdate([...locations, location])

    setNewLocation({
      name: '',
      address: '',
      totalSlots: '',
      occupiedSlots: '',
      distance: '',
      lat: '',
      lng: ''
    })

    alert('Parking location added successfully.')
  }

  function handleDelete(id) {
    const confirmed = window.confirm(
      'Are you sure you want to delete this parking location?'
    )

    if (confirmed) {
      onUpdate(locations.filter(location => location.id !== id))
    }
  }

  return (
    <div className="admin-page">
      <header className="admin-header">
        <div>
          <span className="admin-eyebrow">PARKSMART FEST</span>
          <h1>Admin Dashboard</h1>
          <p>Manage festival parking availability.</p>
        </div>

        <button className="back-button" onClick={onBack}>
          ← Visitor Dashboard
        </button>
      </header>

      <section className="admin-stats">
        <div className="admin-stat">
          <span>Total Spaces</span>
          <h2>{totalSlots}</h2>
        </div>

        <div className="admin-stat">
          <span>Available Spaces</span>
          <h2 className="admin-green">{availableSlots}</h2>
        </div>

        <div className="admin-stat">
          <span>Occupied Spaces</span>
          <h2 className="admin-orange">{occupiedSlots}</h2>
        </div>

        <div className="admin-stat">
          <span>Parking Zones</span>
          <h2>{locations.length}</h2>
        </div>
      </section>

      <section className="admin-section">
        <h2>Manage Parking Locations</h2>
        <p>Use the controls to update occupied parking spaces.</p>

        <div className="admin-location-grid">
          {locations.map(location => {
            const available = location.totalSlots - location.occupiedSlots

            return (
              <article className="admin-location-card" key={location.id}>
                <h3>{location.name}</h3>
                <p>{location.address}</p>

                <div className="admin-availability">
                  <div>
                    <span>Available</span>
                    <strong>{available}</strong>
                  </div>

                  <div>
                    <span>Occupied</span>
                    <strong>{location.occupiedSlots}</strong>
                  </div>

                  <div>
                    <span>Total</span>
                    <strong>{location.totalSlots}</strong>
                  </div>
                </div>

                <div className="occupancy-controls">
                  <button
                    type="button"
                    onClick={() => changeOccupancy(location.id, -1)}
                    disabled={location.occupiedSlots === 0}
                  >
                    −
                  </button>

                  <span>Update occupancy</span>

                  <button
                    type="button"
                    onClick={() => changeOccupancy(location.id, 1)}
                    disabled={location.occupiedSlots === location.totalSlots}
                  >
                    +
                  </button>
                </div>

                <button
                  className="delete-location"
                  onClick={() => handleDelete(location.id)}
                >
                  Delete Location
                </button>
              </article>
            )
          })}
        </div>
      </section>

      <section className="admin-section add-location-section">
        <h2>Add New Parking Location</h2>
        <p>Enter the parking zone details below.</p>

        <form className="add-location-form" onSubmit={handleAddLocation}>
          <label>
            Parking Name
            <input
              name="name"
              value={newLocation.name}
              onChange={handleInputChange}
              placeholder="Example: East Gate Parking"
              required
            />
          </label>

          <label>
            Address
            <input
              name="address"
              value={newLocation.address}
              onChange={handleInputChange}
              placeholder="Parking location address"
              required
            />
          </label>

          <label>
            Total Spaces
            <input
              type="number"
              name="totalSlots"
              min="1"
              step="1"
              value={newLocation.totalSlots}
              onChange={handleInputChange}
              required
            />
          </label>

          <label>
            Occupied Spaces
            <input
              type="number"
              name="occupiedSlots"
              min="0"
              step="1"
              value={newLocation.occupiedSlots}
              onChange={handleInputChange}
              required
            />
          </label>

          <label>
            Distance
            <input
              name="distance"
              value={newLocation.distance}
              onChange={handleInputChange}
              placeholder="Example: 2 km"
              required
            />
          </label>

          <label>
            Latitude
            <input
              type="number"
              name="lat"
              step="any"
              value={newLocation.lat}
              onChange={handleInputChange}
              required
            />
          </label>

          <label>
            Longitude
            <input
              type="number"
              name="lng"
              step="any"
              value={newLocation.lng}
              onChange={handleInputChange}
              required
            />
          </label>

          <button className="add-location-button" type="submit">
            + Add Parking Location
          </button>
        </form>
      </section>
    </div>
  )
}

export default AdminPanel
