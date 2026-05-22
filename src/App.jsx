import { useEffect, useMemo, useState } from 'react'
import { initialData } from './seedData'
import './App.css'

const DATA_KEY = 'petmanager-pro-data'
const SESSION_KEY = 'petmanager-pro-session'
const TODAY = '2026-05-22'

const statusTransitions = {
  Triagem: ['Internado', 'Em tratamento', 'Em isolamento', 'Alta clinica'],
  Internado: ['Em tratamento', 'Em isolamento', 'Alta clinica'],
  'Em tratamento': ['Internado', 'Em isolamento', 'Alta clinica'],
  'Em isolamento': ['Em tratamento', 'Alta clinica'],
  'Alta clinica': ['Disponivel para adocao', 'Em tratamento'],
  'Disponivel para adocao': ['Em tratamento'],
}

const animalStatus = Object.keys(statusTransitions)

const rolePermissions = {
  Administrador: ['dashboard', 'animals', 'clinical', 'stock', 'schedule', 'finance', 'reports', 'audit'],
  Veterinario: ['dashboard', 'animals', 'clinical', 'schedule', 'reports'],
  Estoque: ['dashboard', 'stock', 'reports'],
  Recepcao: ['dashboard', 'animals', 'schedule', 'reports'],
  Financeiro: ['dashboard', 'finance', 'reports'],
}

const tabs = [
  { name: 'Dashboard', icon: 'DB', permission: 'dashboard' },
  { name: 'Animais', icon: 'AN', permission: 'animals' },
  { name: 'Prontuario', icon: 'PR', permission: 'clinical' },
  { name: 'Estoque', icon: 'ET', permission: 'stock' },
  { name: 'Agenda', icon: 'AG', permission: 'schedule' },
  { name: 'Custos', icon: '$', permission: 'finance' },
  { name: 'Relatorios', icon: 'RL', permission: 'reports' },
  { name: 'Auditoria', icon: 'AU', permission: 'audit' },
  { name: 'MVC', icon: '{}', permission: 'dashboard' },
]

function cloneData(data) {
  return JSON.parse(JSON.stringify(data))
}

function mergeData(data) {
  return {
    ...cloneData(initialData),
    ...data,
    users: data?.users?.length ? data.users : initialData.users,
    auditLogs: data?.auditLogs || initialData.auditLogs,
  }
}

function loadStoredData() {
  try {
    const stored = localStorage.getItem(DATA_KEY)
    return stored ? mergeData(JSON.parse(stored)) : cloneData(initialData)
  } catch {
    return cloneData(initialData)
  }
}

async function loadRemoteData() {
  const response = await fetch('/api/data')
  if (!response.ok) throw new Error('API indisponivel')
  return mergeData(await response.json())
}

async function saveRemoteData(data) {
  localStorage.setItem(DATA_KEY, JSON.stringify(data))

  try {
    const response = await fetch('/api/data', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    return response.ok
  } catch {
    return false
  }
}

async function resetRemoteData() {
  try {
    const response = await fetch('/api/reset', { method: 'POST' })
    if (!response.ok) throw new Error('Falha ao resetar API')
    return mergeData(await response.json())
  } catch {
    return cloneData(initialData)
  }
}

function getStoredSession() {
  try {
    const stored = localStorage.getItem(SESSION_KEY)
    return stored ? JSON.parse(stored) : null
  } catch {
    return null
  }
}

function nextId(items) {
  return Math.max(0, ...items.map((item) => Number(item.id) || 0)) + 1
}

function slugify(value) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function makeTimestamp() {
  return new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number(value || 0))
}

function formatDate(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('pt-BR')
}

function formatDateTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function isExpired(dateValue) {
  if (!dateValue) return false
  return new Date(`${dateValue}T00:00:00`) < new Date(`${TODAY}T00:00:00`)
}

function getStockHealth(medication) {
  if (isExpired(medication.expiresAt)) return 'Vencido'
  if (Number(medication.stock) <= 0) return 'Zerado'
  if (Number(medication.stock) <= Number(medication.minStock)) return 'Baixo'
  return 'Seguro'
}

function numberValue(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function csvEscape(value) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`
}

function downloadCsv(filename, rows) {
  if (!rows.length) return

  const headers = Object.keys(rows[0])
  const body = rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))
  const csv = [headers.join(','), ...body].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function App() {
  const [data, setData] = useState(loadStoredData)
  const [user, setUser] = useState(getStoredSession)
  const [activeTab, setActiveTab] = useState('Dashboard')
  const [isLoading, setIsLoading] = useState(true)
  const [syncMode, setSyncMode] = useState('LocalStorage')
  const [animalFilter, setAnimalFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('Todos')
  const [speciesFilter, setSpeciesFilter] = useState('Todos')
  const [selectedAnimalId, setSelectedAnimalId] = useState(1)
  const [notice, setNotice] = useState({
    tone: 'info',
    text: 'Carregando dados do sistema.',
  })
  const [application, setApplication] = useState({
    animalId: 1,
    medicationId: 'amoxi',
    quantity: 4.6,
    vet: 'Dra. Helena Costa',
    evolution: 'Aplicacao registrada conforme protocolo.',
  })
  const [scheduleDraft, setScheduleDraft] = useState({
    animalId: 4,
    date: '2026-05-25T09:00',
    type: 'Vacinacao',
    professional: 'Enf. Paula Lima',
    priority: 'Media',
    medicationId: 'v10',
  })

  useEffect(() => {
    let alive = true

    async function loadData() {
      try {
        const remote = await loadRemoteData()
        if (!alive) return
        setData(remote)
        localStorage.setItem(DATA_KEY, JSON.stringify(remote))
        setSyncMode('API local')
        setNotice({ tone: 'success', text: 'Dados carregados da API local com persistencia JSON.' })
      } catch {
        if (!alive) return
        setSyncMode('LocalStorage')
        setNotice({ tone: 'warning', text: 'API local offline; usando persistencia do navegador.' })
      } finally {
        if (alive) setIsLoading(false)
      }
    }

    loadData()
    return () => {
      alive = false
    }
  }, [])

  const animals = data.animals
  const medications = data.medications
  const treatments = data.treatments
  const vaccinations = data.vaccinations
  const attendances = data.attendances
  const appointments = data.appointments
  const movements = data.movements
  const beds = data.beds
  const examCosts = data.examCosts
  const auditLogs = data.auditLogs

  const availableTabs = useMemo(() => {
    const permissions = rolePermissions[user?.role] || []
    return tabs.filter((tab) => permissions.includes(tab.permission))
  }, [user])

  const selectedAnimal = animals.find((animal) => animal.id === selectedAnimalId)
  const selectedMedication = medications.find(
    (medication) => medication.id === application.medicationId,
  )
  const scheduleMedication = medications.find(
    (medication) => medication.id === scheduleDraft.medicationId,
  )

  const pendingVaccinesByAnimal = useMemo(() => {
    return vaccinations.reduce((acc, vaccine) => {
      if (vaccine.status === 'Pendente') {
        acc[vaccine.animalId] = (acc[vaccine.animalId] || 0) + 1
      }
      return acc
    }, {})
  }, [vaccinations])

  const openTreatmentsByAnimal = useMemo(() => {
    return treatments.reduce((acc, treatment) => {
      if (treatment.status === 'Em aberto') {
        acc[treatment.animalId] = (acc[treatment.animalId] || 0) + 1
      }
      return acc
    }, {})
  }, [treatments])

  const costRows = useMemo(() => {
    return animals.map((animal) => {
      const medicationCost = movements
        .filter((movement) => movement.animalId === animal.id && movement.type === 'saida')
        .reduce((total, movement) => {
          const medication = medications.find((item) => item.id === movement.medicationId)
          return total + numberValue(movement.quantity) * numberValue(medication?.costPerUnit)
        }, 0)
      const examCost = examCosts
        .filter((exam) => exam.animalId === animal.id)
        .reduce((total, exam) => total + numberValue(exam.value), 0)
      const procedureCost = attendances.filter((item) => item.animalId === animal.id).length * 45

      return {
        animal,
        food: numberValue(animal.foodCost),
        medications: medicationCost,
        exams: examCost,
        procedures: procedureCost,
        total: numberValue(animal.foodCost) + medicationCost + examCost + procedureCost,
      }
    })
  }, [animals, attendances, examCosts, medications, movements])

  const dashboard = useMemo(() => {
    const occupiedBeds = beds.filter((bed) => bed.animalId).length
    const totalCost = costRows.reduce((total, row) => total + row.total, 0)
    const criticalAnimals = animals.filter((animal) => animal.criticality === 'Alto').length
    const stockAlerts = medications.filter((medication) => getStockHealth(medication) !== 'Seguro').length
    const scheduledToday = appointments.filter((appointment) =>
      appointment.date.startsWith('2026-05-23'),
    ).length

    return {
      occupiedBeds,
      bedRate: Math.round((occupiedBeds / Math.max(beds.length, 1)) * 100),
      totalCost,
      criticalAnimals,
      stockAlerts,
      scheduledToday,
    }
  }, [animals, appointments, beds, costRows, medications])

  const filteredAnimals = useMemo(() => {
    const term = animalFilter.trim().toLowerCase()
    return animals.filter((animal) => {
      const matchesTerm =
        !term ||
        animal.name.toLowerCase().includes(term) ||
        animal.species.toLowerCase().includes(term) ||
        animal.breed.toLowerCase().includes(term)
      const matchesStatus = statusFilter === 'Todos' || animal.status === statusFilter
      const matchesSpecies = speciesFilter === 'Todos' || animal.species === speciesFilter
      return matchesTerm && matchesStatus && matchesSpecies
    })
  }, [animalFilter, animals, speciesFilter, statusFilter])

  const doseSuggestion = useMemo(() => {
    if (!selectedAnimal || !selectedMedication) return null
    if (!selectedMedication.doseMgKg || !selectedMedication.concentrationMgMl) {
      return {
        totalMg: null,
        volume: 1,
        label: `1 ${selectedMedication?.unit || 'dose'} padrao`,
      }
    }

    const totalMg = selectedAnimal.weight * selectedMedication.doseMgKg
    const volume = totalMg / selectedMedication.concentrationMgMl
    return {
      totalMg,
      volume,
      label: `${totalMg.toFixed(1)} mg, equivalente a ${volume.toFixed(1)} ${selectedMedication.unit}`,
    }
  }, [selectedAnimal, selectedMedication])

  function can(permission) {
    return Boolean(user && rolePermissions[user.role]?.includes(permission))
  }

  function requirePermission(permission, message) {
    if (can(permission)) return true
    setNotice({
      tone: 'danger',
      text: message || 'Seu perfil nao tem permissao para executar esta acao.',
    })
    return false
  }

  function persist(nextData) {
    saveRemoteData(nextData).then((ok) => {
      setSyncMode(ok ? 'API local' : 'LocalStorage')
    })
  }

  function commitData(updater, action, message) {
    setData((current) => {
      const updated = typeof updater === 'function' ? updater(current) : updater
      const nextLogs = action
        ? [
            {
              id: nextId(updated.auditLogs || []),
              at: makeTimestamp(),
              user: user?.name || 'Sessao demo',
              role: user?.role || 'Nao autenticado',
              action,
            },
            ...(updated.auditLogs || []),
          ].slice(0, 120)
        : updated.auditLogs
      const nextData = { ...updated, auditLogs: nextLogs }
      persist(nextData)
      return nextData
    })

    if (message) setNotice(message)
  }

  function handleLogin(email, password) {
    const foundUser = data.users.find(
      (candidate) =>
        candidate.email.toLowerCase() === email.trim().toLowerCase() &&
        candidate.password === password,
    )

    if (!foundUser) {
      setNotice({ tone: 'danger', text: 'E-mail ou senha invalidos.' })
      return false
    }

    const session = {
      id: foundUser.id,
      name: foundUser.name,
      role: foundUser.role,
      email: foundUser.email,
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    setUser(session)
    setActiveTab('Dashboard')
    setNotice({ tone: 'success', text: `Bem-vindo, ${session.name}. Perfil: ${session.role}.` })
    return true
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY)
    setUser(null)
    setNotice({ tone: 'info', text: 'Sessao encerrada.' })
  }

  async function resetData() {
    if (!requirePermission('audit', 'Somente administrador pode restaurar dados.')) return
    const fresh = await resetRemoteData()
    localStorage.setItem(DATA_KEY, JSON.stringify(fresh))
    setData(fresh)
    setNotice({ tone: 'success', text: 'Dados restaurados para o estado inicial.' })
  }

  function getAdoptionBlockers(animal, sourceData = data) {
    const blockers = []
    const pendingVaccines = sourceData.vaccinations.filter(
      (vaccine) => vaccine.animalId === animal.id && vaccine.status === 'Pendente',
    )
    const openTreatments = sourceData.treatments.filter(
      (treatment) => treatment.animalId === animal.id && treatment.status === 'Em aberto',
    )

    if (pendingVaccines.length) blockers.push(`${pendingVaccines.length} vacina pendente`)
    if (openTreatments.length) blockers.push(`${openTreatments.length} tratamento em aberto`)
    if (animal.status === 'Em isolamento') blockers.push('animal em isolamento')
    if (animal.criticality === 'Alto') blockers.push('criticidade clinica alta')

    return blockers
  }

  function moveAnimalStatus(animalId, nextStatus) {
    if (!requirePermission('clinical', 'Apenas equipe clinica altera o status do animal.')) return

    const animal = animals.find((item) => item.id === animalId)
    if (!animal || animal.status === nextStatus) return

    const allowed = statusTransitions[animal.status]?.includes(nextStatus)
    if (!allowed) {
      setNotice({
        tone: 'warning',
        text: `Transicao bloqueada: ${animal.status} nao pode ir direto para ${nextStatus}.`,
      })
      return
    }

    if (nextStatus === 'Disponivel para adocao') {
      const blockers = getAdoptionBlockers(animal)
      if (blockers.length) {
        setNotice({
          tone: 'danger',
          text: `${animal.name} nao foi liberado: ${blockers.join(', ')}.`,
        })
        return
      }
    }

    commitData(
      (current) => ({
        ...current,
        animals: current.animals.map((item) =>
          item.id === animalId ? { ...item, status: nextStatus } : item,
        ),
        statusHistory: [
          {
            id: nextId(current.statusHistory || []),
            animalId,
            from: animal.status,
            to: nextStatus,
            at: makeTimestamp(),
            user: user.name,
          },
          ...(current.statusHistory || []),
        ],
      }),
      `Status de ${animal.name} alterado de ${animal.status} para ${nextStatus}.`,
      {
        tone: 'success',
        text: `${animal.name} movido para ${nextStatus}. Regra de fluxo validada.`,
      },
    )
  }

  function releaseForAdoption(animalId) {
    moveAnimalStatus(animalId, 'Disponivel para adocao')
  }

  function saveAnimal(payload) {
    if (!requirePermission('animals', 'Seu perfil nao pode cadastrar animais.')) return

    const weight = numberValue(payload.weight)
    const foodCost = numberValue(payload.foodCost)
    if (!payload.name.trim() || !payload.species.trim() || weight <= 0) {
      setNotice({ tone: 'danger', text: 'Informe nome, especie e peso valido.' })
      return
    }

    commitData(
      (current) => {
        if (payload.id) {
          const original = current.animals.find((animal) => animal.id === Number(payload.id))
          return {
            ...current,
            animals: current.animals.map((animal) =>
              animal.id === Number(payload.id)
                ? {
                    ...animal,
                    ...payload,
                    id: Number(payload.id),
                    status: original?.status || animal.status,
                    weight,
                    foodCost,
                  }
                : animal,
            ),
          }
        }

        return {
          ...current,
          animals: [
            {
              ...payload,
              id: nextId(current.animals),
              status: 'Triagem',
              criticality: payload.criticality || 'Baixo',
              weight,
              foodCost,
            },
            ...current.animals,
          ],
        }
      },
      payload.id ? `Cadastro do animal ${payload.name} atualizado.` : `Animal ${payload.name} cadastrado.`,
      {
        tone: 'success',
        text: payload.id ? 'Cadastro atualizado.' : 'Animal cadastrado em triagem.',
      },
    )
  }

  function deleteAnimal(animalId) {
    if (!requirePermission('audit', 'Somente administrador pode excluir animal.')) return

    const animal = animals.find((item) => item.id === animalId)
    const hasClinicalHistory =
      attendances.some((item) => item.animalId === animalId) ||
      treatments.some((item) => item.animalId === animalId) ||
      movements.some((item) => item.animalId === animalId)

    if (hasClinicalHistory) {
      setNotice({
        tone: 'danger',
        text: 'Exclusao bloqueada: animal possui historico clinico ou movimentacao de estoque.',
      })
      return
    }

    commitData(
      (current) => ({
        ...current,
        animals: current.animals.filter((item) => item.id !== animalId),
        vaccinations: current.vaccinations.filter((item) => item.animalId !== animalId),
      }),
      `Animal ${animal?.name || animalId} excluido do cadastro.`,
      { tone: 'success', text: 'Animal excluido.' },
    )
  }

  function saveMedication(payload) {
    if (!requirePermission('stock', 'Seu perfil nao pode alterar o estoque.')) return

    const stock = numberValue(payload.stock)
    const minStock = numberValue(payload.minStock)
    const costPerUnit = numberValue(payload.costPerUnit)
    const doseMgKg = payload.doseMgKg === '' ? null : numberValue(payload.doseMgKg)
    const concentrationMgMl =
      payload.concentrationMgMl === '' ? null : numberValue(payload.concentrationMgMl)

    if (!payload.name.trim() || !payload.lot.trim() || stock < 0 || minStock < 0) {
      setNotice({ tone: 'danger', text: 'Informe nome, lote e quantidades validas.' })
      return
    }

    commitData(
      (current) => {
        if (payload.id) {
          return {
            ...current,
            medications: current.medications.map((medication) =>
              medication.id === payload.id
                ? {
                    ...medication,
                    ...payload,
                    stock,
                    minStock,
                    costPerUnit,
                    doseMgKg,
                    concentrationMgMl,
                  }
                : medication,
            ),
          }
        }

        const id = `${slugify(payload.name)}-${Date.now().toString(36)}`
        return {
          ...current,
          medications: [
            {
              ...payload,
              id,
              stock,
              minStock,
              costPerUnit,
              doseMgKg,
              concentrationMgMl,
            },
            ...current.medications,
          ],
        }
      },
      payload.id ? `Medicamento ${payload.name} atualizado.` : `Medicamento ${payload.name} cadastrado.`,
      { tone: 'success', text: payload.id ? 'Medicamento atualizado.' : 'Medicamento cadastrado.' },
    )
  }

  function deleteMedication(medicationId) {
    if (!requirePermission('stock', 'Seu perfil nao pode alterar o estoque.')) return

    const medication = medications.find((item) => item.id === medicationId)
    if (movements.some((movement) => movement.medicationId === medicationId)) {
      setNotice({
        tone: 'danger',
        text: 'Exclusao bloqueada: medicamento possui movimentacoes de estoque.',
      })
      return
    }

    commitData(
      (current) => ({
        ...current,
        medications: current.medications.filter((item) => item.id !== medicationId),
      }),
      `Medicamento ${medication?.name || medicationId} excluido.`,
      { tone: 'success', text: 'Medicamento excluido.' },
    )
  }

  function restockMedication(medicationId, quantity = null) {
    if (!requirePermission('stock', 'Seu perfil nao pode repor estoque.')) return

    const medication = medications.find((item) => item.id === medicationId)
    if (!medication) return
    const amount = quantity ? numberValue(quantity) : numberValue(medication.minStock)

    if (amount <= 0) {
      setNotice({ tone: 'danger', text: 'Quantidade de reposicao invalida.' })
      return
    }

    commitData(
      (current) => ({
        ...current,
        medications: current.medications.map((item) =>
          item.id === medicationId
            ? { ...item, stock: Number((numberValue(item.stock) + amount).toFixed(2)) }
            : item,
        ),
        movements: [
          {
            id: nextId(current.movements),
            medicationId,
            animalId: null,
            type: 'entrada',
            quantity: amount,
            date: makeTimestamp(),
            reason: 'Reposicao manual de estoque',
          },
          ...current.movements,
        ],
      }),
      `Reposicao de ${amount} ${medication.unit} para ${medication.name}.`,
      { tone: 'success', text: `${medication.name} recebeu reposicao de estoque.` },
    )
  }

  function applyMedication() {
    if (!requirePermission('clinical', 'Apenas equipe clinica registra aplicacoes.')) return

    const animal = animals.find((item) => item.id === Number(application.animalId))
    const medication = medications.find((item) => item.id === application.medicationId)
    const quantity = numberValue(application.quantity)

    if (!animal || !medication || quantity <= 0) {
      setNotice({ tone: 'danger', text: 'Preencha animal, medicamento e quantidade validos.' })
      return
    }

    if (isExpired(medication.expiresAt)) {
      setNotice({
        tone: 'danger',
        text: `${medication.name} esta vencido e nao pode ser aplicado.`,
      })
      return
    }

    if (numberValue(medication.stock) < quantity) {
      setNotice({
        tone: 'danger',
        text: `${medication.name} nao possui estoque suficiente para a aplicacao.`,
      })
      return
    }

    commitData(
      (current) => {
        const newAttendanceId = nextId(current.attendances)
        return {
          ...current,
          medications: current.medications.map((item) =>
            item.id === medication.id
              ? { ...item, stock: Number((numberValue(item.stock) - quantity).toFixed(2)) }
              : item,
          ),
          movements: [
            {
              id: nextId(current.movements),
              medicationId: medication.id,
              animalId: animal.id,
              type: 'saida',
              quantity,
              date: makeTimestamp(),
              reason: `Atendimento #${newAttendanceId}`,
            },
            ...current.movements,
          ],
          attendances: [
            {
              id: newAttendanceId,
              animalId: animal.id,
              date: makeTimestamp(),
              type: medication.type === 'Vacina' ? 'Vacinacao' : 'Aplicacao',
              vet: application.vet || user.name,
              anamnesis: `Aplicacao de ${medication.name}.`,
              evolution: application.evolution,
              exams: 'Nao solicitado',
              diagnosis: 'Conduta registrada',
              status: 'Finalizado',
            },
            ...current.attendances,
          ],
          vaccinations:
            medication.type === 'Vacina'
              ? markFirstPendingVaccine(current.vaccinations, animal.id, medication.id)
              : current.vaccinations,
        }
      },
      `${medication.name} aplicado em ${animal.name} com baixa automatica de estoque.`,
      {
        tone: 'success',
        text: `${medication.name} aplicado em ${animal.name}; estoque atualizado automaticamente.`,
      },
    )
  }

  function finishTreatment(treatmentId) {
    if (!requirePermission('clinical', 'Apenas equipe clinica finaliza tratamentos.')) return

    const treatment = treatments.find((item) => item.id === treatmentId)
    commitData(
      (current) => ({
        ...current,
        treatments: current.treatments.map((item) =>
          item.id === treatmentId ? { ...item, status: 'Concluido' } : item,
        ),
      }),
      `${treatment?.name || 'Tratamento'} finalizado.`,
      { tone: 'success', text: `${treatment?.name || 'Tratamento'} finalizado no prontuario.` },
    )
  }

  function createTreatment(payload) {
    if (!requirePermission('clinical', 'Apenas equipe clinica cria tratamentos.')) return

    if (!payload.name.trim() || !payload.medicationId || !payload.expectedEnd) {
      setNotice({ tone: 'danger', text: 'Informe tratamento, medicamento e previsao de termino.' })
      return
    }

    commitData(
      (current) => ({
        ...current,
        treatments: [
          {
            id: nextId(current.treatments),
            animalId: Number(payload.animalId),
            name: payload.name,
            medicationId: payload.medicationId,
            status: 'Em aberto',
            startedAt: payload.startedAt || TODAY,
            expectedEnd: payload.expectedEnd,
          },
          ...current.treatments,
        ],
      }),
      `Tratamento ${payload.name} criado.`,
      { tone: 'success', text: 'Tratamento incluido no prontuario.' },
    )
  }

  function createVaccine(payload) {
    if (!requirePermission('clinical', 'Apenas equipe clinica cria pendencia vacinal.')) return

    if (!payload.vaccine.trim() || !payload.medicationId || !payload.dueDate) {
      setNotice({ tone: 'danger', text: 'Informe vacina, medicamento e prazo.' })
      return
    }

    commitData(
      (current) => ({
        ...current,
        vaccinations: [
          {
            id: nextId(current.vaccinations),
            animalId: Number(payload.animalId),
            vaccine: payload.vaccine,
            medicationId: payload.medicationId,
            status: 'Pendente',
            dueDate: payload.dueDate,
          },
          ...current.vaccinations,
        ],
      }),
      `Vacina ${payload.vaccine} marcada como pendente.`,
      { tone: 'success', text: 'Pendencia vacinal criada.' },
    )
  }

  function scheduleAppointment(event) {
    event.preventDefault()
    if (!requirePermission('schedule', 'Seu perfil nao pode criar agendamentos.')) return

    const animal = animals.find((item) => item.id === Number(scheduleDraft.animalId))

    if (!animal || !scheduleDraft.date || !scheduleDraft.professional.trim()) {
      setNotice({ tone: 'danger', text: 'Informe animal, data e profissional.' })
      return
    }

    if (scheduleDraft.type === 'Cirurgia' && animal.status === 'Triagem') {
      setNotice({
        tone: 'warning',
        text: 'Cirurgia bloqueada: animal ainda esta em triagem.',
      })
      return
    }

    if (scheduleDraft.type === 'Vacinacao') {
      if (!scheduleMedication || getStockHealth(scheduleMedication) !== 'Seguro') {
        setNotice({
          tone: 'danger',
          text: `Agendamento bloqueado: ${scheduleMedication?.name || 'vacina'} nao esta disponivel.`,
        })
        return
      }
    }

    commitData(
      (current) => ({
        ...current,
        appointments: [
          {
            id: nextId(current.appointments),
            animalId: animal.id,
            date: scheduleDraft.date,
            type: scheduleDraft.type,
            professional: scheduleDraft.professional,
            priority: scheduleDraft.priority,
            status: 'Agendado',
          },
          ...current.appointments,
        ],
      }),
      `${scheduleDraft.type} agendado para ${animal.name}.`,
      { tone: 'success', text: `${scheduleDraft.type} agendado para ${animal.name}.` },
    )
  }

  function updateAppointmentStatus(appointmentId, status) {
    if (!requirePermission('schedule', 'Seu perfil nao pode alterar agenda.')) return

    const appointment = appointments.find((item) => item.id === appointmentId)
    commitData(
      (current) => ({
        ...current,
        appointments: current.appointments.map((item) =>
          item.id === appointmentId ? { ...item, status } : item,
        ),
      }),
      `Agenda #${appointmentId} alterada para ${status}.`,
      { tone: 'success', text: `${appointment?.type || 'Agenda'} atualizada.` },
    )
  }

  function addExamCost(payload) {
    if (!requirePermission('finance', 'Seu perfil nao pode lancar custos.')) return

    const value = numberValue(payload.value)
    if (!payload.label.trim() || value <= 0) {
      setNotice({ tone: 'danger', text: 'Informe descricao e valor do custo.' })
      return
    }

    commitData(
      (current) => ({
        ...current,
        examCosts: [
          {
            id: nextId(current.examCosts),
            animalId: Number(payload.animalId),
            label: payload.label,
            value,
          },
          ...current.examCosts,
        ],
      }),
      `Custo ${payload.label} lancado.`,
      { tone: 'success', text: 'Custo lancado no modulo financeiro.' },
    )
  }

  function exportCostCsv() {
    downloadCsv(
      'custos-animais.csv',
      costRows.map((row) => ({
        animal: row.animal.name,
        alimentacao: row.food,
        medicamentos: row.medications,
        exames: row.exams,
        procedimentos: row.procedures,
        total: row.total,
      })),
    )
  }

  function exportStockCsv() {
    downloadCsv(
      'estoque-medicamentos.csv',
      medications.map((medication) => ({
        medicamento: medication.name,
        tipo: medication.type,
        lote: medication.lot,
        validade: medication.expiresAt,
        estoque: medication.stock,
        minimo: medication.minStock,
        status: getStockHealth(medication),
      })),
    )
  }

  function exportAdoptionCsv() {
    downloadCsv(
      'bloqueios-adocao.csv',
      animals.map((animal) => ({
        animal: animal.name,
        status: animal.status,
        bloqueios: getAdoptionBlockers(animal).join('; ') || 'Sem bloqueios',
      })),
    )
  }

  if (isLoading) {
    return (
      <div className="loading-screen">
        <strong>PetManager Pro</strong>
        <span>Carregando modulo administrativo...</span>
      </div>
    )
  }

  if (!user) {
    return <LoginScreen users={data.users} notice={notice} onLogin={handleLogin} />
  }

  const visibleActiveTab = availableTabs.some((tab) => tab.name === activeTab)
    ? activeTab
    : availableTabs[0]?.name || 'Dashboard'

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegacao principal">
        <div className="brand">
          <span className="brand-mark">PM</span>
          <div>
            <strong>PetManager Pro</strong>
            <small>MVC administrativo</small>
          </div>
        </div>

        <nav className="tab-list" aria-label="Modulos">
          {availableTabs.map((tab) => (
            <button
              key={tab.name}
              type="button"
              className={visibleActiveTab === tab.name ? 'active' : ''}
              onClick={() => setActiveTab(tab.name)}
            >
              <span aria-hidden="true">{tab.icon}</span>
              {tab.name}
            </button>
          ))}
        </nav>

        <div className="sidebar-summary">
          <span>Ocupacao</span>
          <strong>{dashboard.bedRate}%</strong>
          <div className="progress-track" aria-hidden="true">
            <span style={{ width: `${dashboard.bedRate}%` }} />
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">Controle operacional veterinario</p>
            <h1>{visibleActiveTab}</h1>
          </div>
          <div className="topbar-actions">
            <div className={`notice ${notice.tone}`} role="status">
              {notice.text}
            </div>
            <div className="user-chip">
              <span>{user.name}</span>
              <strong>{user.role}</strong>
              <small>{syncMode}</small>
            </div>
            {can('audit') && (
              <button type="button" className="ghost-button" onClick={resetData}>
                Resetar
              </button>
            )}
            <button type="button" className="secondary-button" onClick={logout}>
              Sair
            </button>
          </div>
        </header>

        {visibleActiveTab === 'Dashboard' && (
          <Dashboard
            animals={animals}
            appointments={appointments}
            auditLogs={auditLogs}
            costRows={costRows}
            dashboard={dashboard}
            medications={medications}
          />
        )}

        {visibleActiveTab === 'Animais' && (
          <AnimalsView
            animalFilter={animalFilter}
            animals={filteredAnimals}
            canDelete={can('audit')}
            deleteAnimal={deleteAnimal}
            moveAnimalStatus={moveAnimalStatus}
            openTreatmentsByAnimal={openTreatmentsByAnimal}
            pendingVaccinesByAnimal={pendingVaccinesByAnimal}
            releaseForAdoption={releaseForAdoption}
            saveAnimal={saveAnimal}
            setAnimalFilter={setAnimalFilter}
            setSelectedAnimalId={setSelectedAnimalId}
            setSpeciesFilter={setSpeciesFilter}
            setStatusFilter={setStatusFilter}
            speciesFilter={speciesFilter}
            statusFilter={statusFilter}
          />
        )}

        {visibleActiveTab === 'Prontuario' && (
          <MedicalRecordView
            animals={animals}
            application={application}
            applyMedication={applyMedication}
            attendances={attendances}
            createTreatment={createTreatment}
            createVaccine={createVaccine}
            doseSuggestion={doseSuggestion}
            finishTreatment={finishTreatment}
            medications={medications}
            selectedAnimal={selectedAnimal}
            selectedAnimalId={selectedAnimalId}
            setApplication={setApplication}
            setSelectedAnimalId={setSelectedAnimalId}
            treatments={treatments}
            vaccinations={vaccinations}
          />
        )}

        {visibleActiveTab === 'Estoque' && (
          <StockView
            deleteMedication={deleteMedication}
            medications={medications}
            movements={movements}
            restockMedication={restockMedication}
            saveMedication={saveMedication}
            animals={animals}
          />
        )}

        {visibleActiveTab === 'Agenda' && (
          <ScheduleView
            animals={animals}
            appointments={appointments}
            medications={medications}
            scheduleAppointment={scheduleAppointment}
            scheduleDraft={scheduleDraft}
            setScheduleDraft={setScheduleDraft}
            updateAppointmentStatus={updateAppointmentStatus}
          />
        )}

        {visibleActiveTab === 'Custos' && (
          <CostsView
            addExamCost={addExamCost}
            animals={animals}
            costRows={costRows}
            examCosts={examCosts}
            exportCostCsv={exportCostCsv}
          />
        )}

        {visibleActiveTab === 'Relatorios' && (
          <ReportsView
            animals={animals}
            auditLogs={auditLogs}
            dashboard={dashboard}
            exportAdoptionCsv={exportAdoptionCsv}
            exportCostCsv={exportCostCsv}
            exportStockCsv={exportStockCsv}
            getAdoptionBlockers={getAdoptionBlockers}
            medications={medications}
            vaccinations={vaccinations}
          />
        )}

        {visibleActiveTab === 'Auditoria' && <AuditView auditLogs={auditLogs} />}

        {visibleActiveTab === 'MVC' && (
          <MvcView
            animalCount={animals.length}
            auditCount={auditLogs.length}
            medicationCount={medications.length}
            syncMode={syncMode}
            treatmentCount={treatments.length}
          />
        )}
      </main>
    </div>
  )
}

function markFirstPendingVaccine(vaccinations, animalId, medicationId) {
  let updatedFirstPending = false
  return vaccinations.map((vaccine) => {
    const isTarget =
      vaccine.animalId === animalId &&
      vaccine.medicationId === medicationId &&
      vaccine.status === 'Pendente'

    if (isTarget && !updatedFirstPending) {
      updatedFirstPending = true
      return { ...vaccine, status: 'Aplicada' }
    }

    return vaccine
  })
}

function LoginScreen({ users, notice, onLogin }) {
  const [credentials, setCredentials] = useState({
    email: 'admin@petmanager.com',
    password: 'admin123',
  })

  function submit(event) {
    event.preventDefault()
    onLogin(credentials.email, credentials.password)
  }

  function fillDemo(user) {
    setCredentials({ email: user.email, password: user.password })
  }

  return (
    <main className="login-screen">
      <section className="login-panel">
        <div>
          <p className="eyebrow">PetManager Pro</p>
          <h1>Entrar no painel</h1>
          <p>
            Use um perfil de demonstracao para testar permissoes, cadastros, estoque,
            relatorios e auditoria.
          </p>
        </div>

        <form className="form-stack" onSubmit={submit}>
          <label>
            E-mail
            <input
              type="email"
              value={credentials.email}
              onChange={(event) =>
                setCredentials((draft) => ({ ...draft, email: event.target.value }))
              }
            />
          </label>
          <label>
            Senha
            <input
              type="password"
              value={credentials.password}
              onChange={(event) =>
                setCredentials((draft) => ({ ...draft, password: event.target.value }))
              }
            />
          </label>
          <button type="submit" className="primary-button">
            Entrar
          </button>
        </form>

        <div className={`notice ${notice.tone}`}>{notice.text}</div>
      </section>

      <section className="login-panel demo-users">
        <div className="panel-heading">
          <h2>Perfis</h2>
          <span>Credenciais de teste</span>
        </div>
        <div className="stack-list">
          {users.map((user) => (
            <button
              type="button"
              className="demo-user"
              key={user.id}
              onClick={() => fillDemo(user)}
            >
              <span>
                <strong>{user.name}</strong>
                <small>{user.email} / {user.password}</small>
              </span>
              <Badge tone="neutral">{user.role}</Badge>
            </button>
          ))}
        </div>
      </section>
    </main>
  )
}

function Dashboard({ animals, appointments, auditLogs, costRows, dashboard, medications }) {
  const maxCost = Math.max(...costRows.map((row) => row.total), 1)
  const lowStock = medications.filter((medication) => getStockHealth(medication) !== 'Seguro')

  return (
    <section className="page-grid">
      <div className="metric-grid">
        <Metric label="Animais ativos" value={animals.length} tone="green" />
        <Metric label="Criticos" value={dashboard.criticalAnimals} tone="red" />
        <Metric label="Agenda 23/05" value={dashboard.scheduledToday} tone="blue" />
        <Metric label="Custo mensal" value={formatCurrency(dashboard.totalCost)} tone="amber" />
      </div>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Custos por animal</h2>
          <span>Alimentacao, medicamentos, exames e procedimentos</span>
        </div>
        <div className="bar-chart">
          {costRows.map((row) => (
            <div className="bar-row" key={row.animal.id}>
              <span>{row.animal.name}</span>
              <div className="bar-track">
                <span style={{ width: `${Math.round((row.total / maxCost) * 100)}%` }} />
              </div>
              <strong>{formatCurrency(row.total)}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Ocupacao de leitos</h2>
          <span>{dashboard.occupiedBeds} leitos ocupados</span>
        </div>
        <div className="donut" style={{ '--value': `${dashboard.bedRate}%` }}>
          <strong>{dashboard.bedRate}%</strong>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Alertas de estoque</h2>
          <span>{lowStock.length} itens exigem atencao</span>
        </div>
        <div className="stack-list">
          {lowStock.map((medication) => (
            <div className="list-item" key={medication.id}>
              <span>
                <strong>{medication.name}</strong>
                <small>Lote {medication.lot}</small>
              </span>
              <Badge tone={stockTone(getStockHealth(medication))}>
                {medication.stock} {medication.unit}
              </Badge>
            </div>
          ))}
        </div>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Fila operacional</h2>
          <span>Proximos atendimentos e prioridades</span>
        </div>
        <DataTable columns={['Horario', 'Animal', 'Tipo', 'Profissional', 'Prioridade', 'Status']}>
          {appointments.slice(0, 6).map((appointment) => {
            const animal = animals.find((item) => item.id === appointment.animalId)
            return (
              <tr key={appointment.id}>
                <td>{formatDateTime(appointment.date)}</td>
                <td>{animal?.name}</td>
                <td>{appointment.type}</td>
                <td>{appointment.professional}</td>
                <td>
                  <Badge tone={appointment.priority === 'Alta' ? 'danger' : 'neutral'}>
                    {appointment.priority}
                  </Badge>
                </td>
                <td>{appointment.status}</td>
              </tr>
            )
          })}
        </DataTable>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Auditoria recente</h2>
          <span>Ultimas acoes salvas</span>
        </div>
        <div className="audit-strip">
          {auditLogs.slice(0, 4).map((log) => (
            <div key={log.id}>
              <strong>{log.action}</strong>
              <span>{log.at} - {log.user}</span>
            </div>
          ))}
        </div>
      </section>
    </section>
  )
}

function AnimalsView({
  animalFilter,
  animals,
  canDelete,
  deleteAnimal,
  moveAnimalStatus,
  openTreatmentsByAnimal,
  pendingVaccinesByAnimal,
  releaseForAdoption,
  saveAnimal,
  setAnimalFilter,
  setSelectedAnimalId,
  setSpeciesFilter,
  setStatusFilter,
  speciesFilter,
  statusFilter,
}) {
  const [draft, setDraft] = useState(getBlankAnimal())

  function editAnimal(animal) {
    setDraft({
      id: animal.id,
      name: animal.name,
      species: animal.species,
      breed: animal.breed,
      sex: animal.sex,
      age: animal.age,
      weight: animal.weight,
      criticality: animal.criticality,
      entryDate: animal.entryDate,
      bed: animal.bed,
      foodCost: animal.foodCost,
      notes: animal.notes,
    })
    setSelectedAnimalId(animal.id)
  }

  function submit(event) {
    event.preventDefault()
    saveAnimal(draft)
    if (!draft.id) setDraft(getBlankAnimal())
  }

  return (
    <section className="page-grid">
      <section className="panel">
        <div className="panel-heading">
          <h2>{draft.id ? 'Editar animal' : 'Novo animal'}</h2>
          <span>Cadastro administrativo</span>
        </div>
        <form className="form-stack" onSubmit={submit}>
          <div className="form-grid two">
            <label>
              Nome
              <input
                value={draft.name}
                onChange={(event) => setDraft((item) => ({ ...item, name: event.target.value }))}
              />
            </label>
            <label>
              Especie
              <select
                value={draft.species}
                onChange={(event) => setDraft((item) => ({ ...item, species: event.target.value }))}
              >
                <option>Canino</option>
                <option>Felino</option>
                <option>Ave</option>
                <option>Outro</option>
              </select>
            </label>
            <label>
              Raca
              <input
                value={draft.breed}
                onChange={(event) => setDraft((item) => ({ ...item, breed: event.target.value }))}
              />
            </label>
            <label>
              Sexo
              <select
                value={draft.sex}
                onChange={(event) => setDraft((item) => ({ ...item, sex: event.target.value }))}
              >
                <option>Femea</option>
                <option>Macho</option>
              </select>
            </label>
            <label>
              Idade
              <input
                value={draft.age}
                onChange={(event) => setDraft((item) => ({ ...item, age: event.target.value }))}
              />
            </label>
            <label>
              Peso kg
              <input
                type="number"
                min="0"
                step="0.1"
                value={draft.weight}
                onChange={(event) => setDraft((item) => ({ ...item, weight: event.target.value }))}
              />
            </label>
            <label>
              Criticidade
              <select
                value={draft.criticality}
                onChange={(event) =>
                  setDraft((item) => ({ ...item, criticality: event.target.value }))
                }
              >
                <option>Baixo</option>
                <option>Moderado</option>
                <option>Alto</option>
              </select>
            </label>
            <label>
              Entrada
              <input
                type="date"
                value={draft.entryDate}
                onChange={(event) =>
                  setDraft((item) => ({ ...item, entryDate: event.target.value }))
                }
              />
            </label>
            <label>
              Leito
              <input
                value={draft.bed}
                onChange={(event) => setDraft((item) => ({ ...item, bed: event.target.value }))}
              />
            </label>
            <label>
              Custo alimento
              <input
                type="number"
                min="0"
                value={draft.foodCost}
                onChange={(event) =>
                  setDraft((item) => ({ ...item, foodCost: event.target.value }))
                }
              />
            </label>
          </div>
          <label>
            Observacoes
            <textarea
              rows="3"
              value={draft.notes}
              onChange={(event) => setDraft((item) => ({ ...item, notes: event.target.value }))}
            />
          </label>
          <div className="inline-actions">
            <button type="submit" className="primary-button">
              {draft.id ? 'Salvar alteracoes' : 'Cadastrar animal'}
            </button>
            {draft.id && (
              <button type="button" className="secondary-button" onClick={() => setDraft(getBlankAnimal())}>
                Cancelar edicao
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>DataTable de animais</h2>
          <span>Filtros por nome, especie e status clinico</span>
        </div>

        <div className="toolbar">
          <label>
            Busca
            <input
              value={animalFilter}
              onChange={(event) => setAnimalFilter(event.target.value)}
              placeholder="Nome, especie ou raca"
            />
          </label>
          <label>
            Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option>Todos</option>
              {animalStatus.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
          <label>
            Especie
            <select value={speciesFilter} onChange={(event) => setSpeciesFilter(event.target.value)}>
              <option>Todos</option>
              <option>Canino</option>
              <option>Felino</option>
              <option>Ave</option>
              <option>Outro</option>
            </select>
          </label>
        </div>

        <DataTable
          columns={[
            'Animal',
            'Especie',
            'Peso',
            'Status',
            'Pendencias',
            'Leito',
            'Transicao',
            'Acoes',
          ]}
        >
          {animals.map((animal) => (
            <tr key={animal.id}>
              <td>
                <button
                  type="button"
                  className="table-link"
                  onClick={() => setSelectedAnimalId(animal.id)}
                >
                  {animal.name}
                </button>
                <small>{animal.breed}</small>
              </td>
              <td>{animal.species}</td>
              <td>{animal.weight} kg</td>
              <td>
                <Badge tone={statusTone(animal.status)}>{animal.status}</Badge>
              </td>
              <td>
                <span className="pending-line">
                  {pendingVaccinesByAnimal[animal.id] || 0} vacinas
                </span>
                <span className="pending-line">
                  {openTreatmentsByAnimal[animal.id] || 0} tratamentos
                </span>
              </td>
              <td>{animal.bed}</td>
              <td>
                <select
                  value={animal.status}
                  onChange={(event) => moveAnimalStatus(animal.id, event.target.value)}
                >
                  {animalStatus.map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
              </td>
              <td>
                <div className="row-actions">
                  <button type="button" className="compact-button" onClick={() => editAnimal(animal)}>
                    Editar
                  </button>
                  <button type="button" className="compact-button" onClick={() => releaseForAdoption(animal.id)}>
                    Liberar
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      className="danger-button small"
                      onClick={() => deleteAnimal(animal.id)}
                    >
                      Excluir
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </DataTable>
      </section>
    </section>
  )
}

function MedicalRecordView({
  animals,
  application,
  applyMedication,
  attendances,
  createTreatment,
  createVaccine,
  doseSuggestion,
  finishTreatment,
  medications,
  selectedAnimal,
  selectedAnimalId,
  setApplication,
  setSelectedAnimalId,
  treatments,
  vaccinations,
}) {
  const [treatmentDraft, setTreatmentDraft] = useState({
    name: '',
    medicationId: 'amoxi',
    startedAt: TODAY,
    expectedEnd: '2026-06-01',
  })
  const [vaccineDraft, setVaccineDraft] = useState({
    vaccine: 'V10',
    medicationId: 'v10',
    dueDate: '2026-06-10',
  })

  const animalAttendances = attendances.filter((item) => item.animalId === selectedAnimalId)
  const animalTreatments = treatments.filter((item) => item.animalId === selectedAnimalId)
  const animalVaccinations = vaccinations.filter((item) => item.animalId === selectedAnimalId)
  const vaccineMedications = medications.filter((medication) => medication.type === 'Vacina')

  function submitTreatment(event) {
    event.preventDefault()
    createTreatment({ ...treatmentDraft, animalId: selectedAnimalId })
    setTreatmentDraft((draft) => ({ ...draft, name: '' }))
  }

  function submitVaccine(event) {
    event.preventDefault()
    createVaccine({ ...vaccineDraft, animalId: selectedAnimalId })
  }

  return (
    <section className="page-grid">
      <section className="panel">
        <div className="panel-heading">
          <h2>Animal selecionado</h2>
          <span>Prontuario eletronico</span>
        </div>
        <label>
          Animal
          <select
            value={selectedAnimalId}
            onChange={(event) => {
              const animalId = Number(event.target.value)
              setSelectedAnimalId(animalId)
              setApplication((draft) => ({ ...draft, animalId }))
            }}
          >
            {animals.map((animal) => (
              <option value={animal.id} key={animal.id}>
                {animal.name}
              </option>
            ))}
          </select>
        </label>

        {selectedAnimal && (
          <div className="record-summary">
            <strong>{selectedAnimal.name}</strong>
            <span>{selectedAnimal.species} / {selectedAnimal.weight} kg / {selectedAnimal.age}</span>
            <p>{selectedAnimal.notes}</p>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Aplicacao e dosagem</h2>
          <span>Baixa estoque + prontuario</span>
        </div>
        <div className="form-grid two">
          <label>
            Medicamento
            <select
              value={application.medicationId}
              onChange={(event) =>
                setApplication((draft) => ({
                  ...draft,
                  medicationId: event.target.value,
                  quantity:
                    medications.find((item) => item.id === event.target.value)?.type === 'Vacina'
                      ? 1
                      : draft.quantity,
                }))
              }
            >
              {medications.map((medication) => (
                <option value={medication.id} key={medication.id}>
                  {medication.name} ({getStockHealth(medication)})
                </option>
              ))}
            </select>
          </label>
          <label>
            Quantidade usada
            <input
              type="number"
              min="0"
              step="0.1"
              value={application.quantity}
              onChange={(event) =>
                setApplication((draft) => ({ ...draft, quantity: event.target.value }))
              }
            />
          </label>
        </div>
        <div className="dose-box">
          <span>Dose sugerida</span>
          <strong>{doseSuggestion?.label}</strong>
        </div>
        <label>
          Evolucao clinica
          <textarea
            value={application.evolution}
            onChange={(event) =>
              setApplication((draft) => ({ ...draft, evolution: event.target.value }))
            }
            rows="3"
          />
        </label>
        <button type="button" className="primary-button" onClick={applyMedication}>
          Registrar aplicacao
        </button>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Atendimentos</h2>
          <span>Anamnese, evolucao, exames e diagnostico</span>
        </div>
        <DataTable columns={['Data', 'Tipo', 'Veterinario', 'Anamnese', 'Evolucao', 'Exames']}>
          {animalAttendances.map((attendance) => (
            <tr key={attendance.id}>
              <td>{attendance.date}</td>
              <td>{attendance.type}</td>
              <td>{attendance.vet}</td>
              <td>{attendance.anamnesis}</td>
              <td>{attendance.evolution}</td>
              <td>{attendance.exams}</td>
            </tr>
          ))}
        </DataTable>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Novo tratamento</h2>
          <span>Regra de pendencia clinica</span>
        </div>
        <form className="form-stack" onSubmit={submitTreatment}>
          <label>
            Nome do tratamento
            <input
              value={treatmentDraft.name}
              onChange={(event) =>
                setTreatmentDraft((draft) => ({ ...draft, name: event.target.value }))
              }
            />
          </label>
          <label>
            Medicamento base
            <select
              value={treatmentDraft.medicationId}
              onChange={(event) =>
                setTreatmentDraft((draft) => ({ ...draft, medicationId: event.target.value }))
              }
            >
              {medications.map((medication) => (
                <option value={medication.id} key={medication.id}>
                  {medication.name}
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid two">
            <label>
              Inicio
              <input
                type="date"
                value={treatmentDraft.startedAt}
                onChange={(event) =>
                  setTreatmentDraft((draft) => ({ ...draft, startedAt: event.target.value }))
                }
              />
            </label>
            <label>
              Previsao
              <input
                type="date"
                value={treatmentDraft.expectedEnd}
                onChange={(event) =>
                  setTreatmentDraft((draft) => ({ ...draft, expectedEnd: event.target.value }))
                }
              />
            </label>
          </div>
          <button type="submit" className="primary-button">
            Criar tratamento
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Tratamentos</h2>
          <span>Status terapeutico</span>
        </div>
        <div className="stack-list">
          {animalTreatments.map((treatment) => (
            <div className="list-item" key={treatment.id}>
              <span>
                <strong>{treatment.name}</strong>
                <small>{formatDate(treatment.startedAt)} ate {formatDate(treatment.expectedEnd)}</small>
              </span>
              {treatment.status === 'Em aberto' ? (
                <button
                  type="button"
                  className="compact-button"
                  onClick={() => finishTreatment(treatment.id)}
                >
                  Concluir
                </button>
              ) : (
                <Badge tone="success">{treatment.status}</Badge>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Nova vacina</h2>
          <span>Pendencia para adocao</span>
        </div>
        <form className="form-stack" onSubmit={submitVaccine}>
          <label>
            Vacina
            <input
              value={vaccineDraft.vaccine}
              onChange={(event) =>
                setVaccineDraft((draft) => ({ ...draft, vaccine: event.target.value }))
              }
            />
          </label>
          <label>
            Item de estoque
            <select
              value={vaccineDraft.medicationId}
              onChange={(event) =>
                setVaccineDraft((draft) => ({ ...draft, medicationId: event.target.value }))
              }
            >
              {vaccineMedications.map((medication) => (
                <option value={medication.id} key={medication.id}>
                  {medication.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Prazo
            <input
              type="date"
              value={vaccineDraft.dueDate}
              onChange={(event) =>
                setVaccineDraft((draft) => ({ ...draft, dueDate: event.target.value }))
              }
            />
          </label>
          <button type="submit" className="primary-button">
            Criar pendencia
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Vacinas</h2>
          <span>Pendencias clinicas</span>
        </div>
        <div className="stack-list">
          {animalVaccinations.map((vaccine) => (
            <div className="list-item" key={vaccine.id}>
              <span>
                <strong>{vaccine.vaccine}</strong>
                <small>Prazo {formatDate(vaccine.dueDate)}</small>
              </span>
              <Badge tone={vaccine.status === 'Pendente' ? 'warning' : 'success'}>
                {vaccine.status}
              </Badge>
            </div>
          ))}
        </div>
      </section>
    </section>
  )
}

function StockView({ animals, deleteMedication, medications, movements, restockMedication, saveMedication }) {
  const [draft, setDraft] = useState(getBlankMedication())

  function editMedication(medication) {
    setDraft({ ...medication })
  }

  function submit(event) {
    event.preventDefault()
    saveMedication(draft)
    if (!draft.id) setDraft(getBlankMedication())
  }

  return (
    <section className="page-grid">
      <section className="panel">
        <div className="panel-heading">
          <h2>{draft.id ? 'Editar item' : 'Novo item'}</h2>
          <span>Medicamento, lote e custo</span>
        </div>
        <form className="form-stack" onSubmit={submit}>
          <div className="form-grid two">
            <label>
              Nome
              <input
                value={draft.name}
                onChange={(event) => setDraft((item) => ({ ...item, name: event.target.value }))}
              />
            </label>
            <label>
              Tipo
              <select
                value={draft.type}
                onChange={(event) => setDraft((item) => ({ ...item, type: event.target.value }))}
              >
                <option>Antibiotico</option>
                <option>Anti-inflamatorio</option>
                <option>Antiparasitario</option>
                <option>Vacina</option>
                <option>Outro</option>
              </select>
            </label>
            <label>
              Principio ativo
              <input
                value={draft.active}
                onChange={(event) => setDraft((item) => ({ ...item, active: event.target.value }))}
              />
            </label>
            <label>
              Unidade
              <input
                value={draft.unit}
                onChange={(event) => setDraft((item) => ({ ...item, unit: event.target.value }))}
              />
            </label>
            <label>
              Estoque
              <input
                type="number"
                min="0"
                step="0.1"
                value={draft.stock}
                onChange={(event) => setDraft((item) => ({ ...item, stock: event.target.value }))}
              />
            </label>
            <label>
              Minimo
              <input
                type="number"
                min="0"
                step="0.1"
                value={draft.minStock}
                onChange={(event) =>
                  setDraft((item) => ({ ...item, minStock: event.target.value }))
                }
              />
            </label>
            <label>
              Lote
              <input
                value={draft.lot}
                onChange={(event) => setDraft((item) => ({ ...item, lot: event.target.value }))}
              />
            </label>
            <label>
              Validade
              <input
                type="date"
                value={draft.expiresAt}
                onChange={(event) =>
                  setDraft((item) => ({ ...item, expiresAt: event.target.value }))
                }
              />
            </label>
            <label>
              Dose mg/kg
              <input
                type="number"
                min="0"
                step="0.1"
                value={draft.doseMgKg ?? ''}
                onChange={(event) =>
                  setDraft((item) => ({ ...item, doseMgKg: event.target.value }))
                }
              />
            </label>
            <label>
              Conc. mg/ml
              <input
                type="number"
                min="0"
                step="0.1"
                value={draft.concentrationMgMl ?? ''}
                onChange={(event) =>
                  setDraft((item) => ({ ...item, concentrationMgMl: event.target.value }))
                }
              />
            </label>
            <label>
              Custo unitario
              <input
                type="number"
                min="0"
                step="0.1"
                value={draft.costPerUnit}
                onChange={(event) =>
                  setDraft((item) => ({ ...item, costPerUnit: event.target.value }))
                }
              />
            </label>
          </div>
          <div className="inline-actions">
            <button type="submit" className="primary-button">
              {draft.id ? 'Salvar item' : 'Cadastrar item'}
            </button>
            {draft.id && (
              <button type="button" className="secondary-button" onClick={() => setDraft(getBlankMedication())}>
                Cancelar edicao
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Medicamentos e lotes</h2>
          <span>Bloqueio por validade, lote e estoque</span>
        </div>
        <DataTable columns={['Medicamento', 'Tipo', 'Lote', 'Validade', 'Estoque', 'Status', 'Acoes']}>
          {medications.map((medication) => (
            <tr key={medication.id}>
              <td>
                <strong>{medication.name}</strong>
                <small>{medication.active}</small>
              </td>
              <td>{medication.type}</td>
              <td>{medication.lot}</td>
              <td>{formatDate(medication.expiresAt)}</td>
              <td>{medication.stock} {medication.unit}</td>
              <td>
                <Badge tone={stockTone(getStockHealth(medication))}>
                  {getStockHealth(medication)}
                </Badge>
              </td>
              <td>
                <div className="row-actions">
                  <button
                    type="button"
                    className="compact-button"
                    onClick={() => restockMedication(medication.id)}
                  >
                    Repor
                  </button>
                  <button type="button" className="compact-button" onClick={() => editMedication(medication)}>
                    Editar
                  </button>
                  <button
                    type="button"
                    className="danger-button small"
                    onClick={() => deleteMedication(medication.id)}
                  >
                    Excluir
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </DataTable>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Movimentacoes</h2>
          <span>Auditoria de entradas e saidas</span>
        </div>
        <DataTable columns={['Data', 'Medicamento', 'Animal', 'Tipo', 'Qtd.', 'Motivo']}>
          {movements.map((movement) => {
            const medication = medications.find((item) => item.id === movement.medicationId)
            const animal = animals.find((item) => item.id === movement.animalId)
            return (
              <tr key={movement.id}>
                <td>{movement.date}</td>
                <td>{medication?.name}</td>
                <td>{animal?.name || '-'}</td>
                <td>{movement.type}</td>
                <td>{movement.quantity}</td>
                <td>{movement.reason}</td>
              </tr>
            )
          })}
        </DataTable>
      </section>
    </section>
  )
}

function ScheduleView({
  animals,
  appointments,
  medications,
  scheduleAppointment,
  scheduleDraft,
  setScheduleDraft,
  updateAppointmentStatus,
}) {
  const selectedVaccine = medications.find((item) => item.id === scheduleDraft.medicationId)
  const isBlockedVaccine =
    scheduleDraft.type === 'Vacinacao' && (!selectedVaccine || getStockHealth(selectedVaccine) !== 'Seguro')

  return (
    <section className="page-grid">
      <section className="panel">
        <div className="panel-heading">
          <h2>Novo agendamento</h2>
          <span>Controller valida estoque antes da vacina</span>
        </div>
        <form className="form-stack" onSubmit={scheduleAppointment}>
          <label>
            Animal
            <select
              value={scheduleDraft.animalId}
              onChange={(event) =>
                setScheduleDraft((draft) => ({ ...draft, animalId: Number(event.target.value) }))
              }
            >
              {animals.map((animal) => (
                <option value={animal.id} key={animal.id}>
                  {animal.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tipo
            <select
              value={scheduleDraft.type}
              onChange={(event) =>
                setScheduleDraft((draft) => ({ ...draft, type: event.target.value }))
              }
            >
              <option>Consulta</option>
              <option>Triagem</option>
              <option>Cirurgia</option>
              <option>Vacinacao</option>
              <option>Retorno</option>
            </select>
          </label>
          {scheduleDraft.type === 'Vacinacao' && (
            <label>
              Vacina
              <select
                value={scheduleDraft.medicationId}
                onChange={(event) =>
                  setScheduleDraft((draft) => ({ ...draft, medicationId: event.target.value }))
                }
              >
                {medications
                  .filter((medication) => medication.type === 'Vacina')
                  .map((medication) => (
                    <option value={medication.id} key={medication.id}>
                      {medication.name} ({getStockHealth(medication)})
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Data e hora
            <input
              type="datetime-local"
              value={scheduleDraft.date}
              onChange={(event) =>
                setScheduleDraft((draft) => ({ ...draft, date: event.target.value }))
              }
            />
          </label>
          <label>
            Profissional
            <input
              value={scheduleDraft.professional}
              onChange={(event) =>
                setScheduleDraft((draft) => ({ ...draft, professional: event.target.value }))
              }
            />
          </label>
          <label>
            Prioridade
            <select
              value={scheduleDraft.priority}
              onChange={(event) =>
                setScheduleDraft((draft) => ({ ...draft, priority: event.target.value }))
              }
            >
              <option>Baixa</option>
              <option>Media</option>
              <option>Alta</option>
            </select>
          </label>
          <button type="submit" className="primary-button" disabled={isBlockedVaccine}>
            Confirmar agenda
          </button>
          {isBlockedVaccine && (
            <p className="form-alert">Vacina selecionada esta indisponivel para agendamento.</p>
          )}
        </form>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Agenda e triagem</h2>
          <span>Fila operacional de consultas, cirurgias e vacinas</span>
        </div>
        <DataTable columns={['Quando', 'Animal', 'Tipo', 'Profissional', 'Prioridade', 'Status']}>
          {appointments.map((appointment) => {
            const animal = animals.find((item) => item.id === appointment.animalId)
            return (
              <tr key={appointment.id}>
                <td>{formatDateTime(appointment.date)}</td>
                <td>{animal?.name}</td>
                <td>{appointment.type}</td>
                <td>{appointment.professional}</td>
                <td>
                  <Badge tone={appointment.priority === 'Alta' ? 'danger' : 'neutral'}>
                    {appointment.priority}
                  </Badge>
                </td>
                <td>
                  <select
                    value={appointment.status}
                    onChange={(event) => updateAppointmentStatus(appointment.id, event.target.value)}
                  >
                    <option>Agendado</option>
                    <option>Em atendimento</option>
                    <option>Finalizado</option>
                    <option>Cancelado</option>
                    <option>Bloqueado por estoque</option>
                  </select>
                </td>
              </tr>
            )
          })}
        </DataTable>
      </section>
    </section>
  )
}

function CostsView({ addExamCost, animals, costRows, examCosts, exportCostCsv }) {
  const [draft, setDraft] = useState({
    animalId: animals[0]?.id || 1,
    label: '',
    value: '',
  })
  const total = costRows.reduce((sum, row) => sum + row.total, 0)
  const average = total / Math.max(costRows.length, 1)

  function submit(event) {
    event.preventDefault()
    addExamCost(draft)
    setDraft((item) => ({ ...item, label: '', value: '' }))
  }

  return (
    <section className="page-grid">
      <div className="metric-grid">
        <Metric label="Total mensal" value={formatCurrency(total)} tone="green" />
        <Metric label="Media por animal" value={formatCurrency(average)} tone="blue" />
        <Metric label="Maior custo" value={formatCurrency(Math.max(...costRows.map((row) => row.total)))} tone="amber" />
        <Metric label="Custos extras" value={examCosts.length} tone="red" />
      </div>

      <section className="panel">
        <div className="panel-heading">
          <h2>Lancar custo</h2>
          <span>Exame ou procedimento extra</span>
        </div>
        <form className="form-stack" onSubmit={submit}>
          <label>
            Animal
            <select
              value={draft.animalId}
              onChange={(event) =>
                setDraft((item) => ({ ...item, animalId: Number(event.target.value) }))
              }
            >
              {animals.map((animal) => (
                <option value={animal.id} key={animal.id}>
                  {animal.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Descricao
            <input
              value={draft.label}
              onChange={(event) => setDraft((item) => ({ ...item, label: event.target.value }))}
            />
          </label>
          <label>
            Valor
            <input
              type="number"
              min="0"
              step="0.01"
              value={draft.value}
              onChange={(event) => setDraft((item) => ({ ...item, value: event.target.value }))}
            />
          </label>
          <button type="submit" className="primary-button">
            Lancar custo
          </button>
        </form>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Modulo de custos</h2>
          <span>Custo = comida + medicamentos + exames + procedimentos</span>
        </div>
        <div className="inline-actions end">
          <button type="button" className="secondary-button" onClick={exportCostCsv}>
            Exportar CSV
          </button>
        </div>
        <DataTable columns={['Animal', 'Alimentacao', 'Medicamentos', 'Exames', 'Procedimentos', 'Total']}>
          {costRows.map((row) => (
            <tr key={row.animal.id}>
              <td>{row.animal.name}</td>
              <td>{formatCurrency(row.food)}</td>
              <td>{formatCurrency(row.medications)}</td>
              <td>{formatCurrency(row.exams)}</td>
              <td>{formatCurrency(row.procedures)}</td>
              <td>
                <strong>{formatCurrency(row.total)}</strong>
              </td>
            </tr>
          ))}
        </DataTable>
      </section>
    </section>
  )
}

function ReportsView({
  animals,
  auditLogs,
  dashboard,
  exportAdoptionCsv,
  exportCostCsv,
  exportStockCsv,
  getAdoptionBlockers,
  medications,
  vaccinations,
}) {
  const pendingVaccines = vaccinations.filter((vaccine) => vaccine.status === 'Pendente')
  const blockedAdoptions = animals.filter((animal) => getAdoptionBlockers(animal).length)
  const unsafeStock = medications.filter((medication) => getStockHealth(medication) !== 'Seguro')

  return (
    <section className="page-grid">
      <div className="metric-grid">
        <Metric label="Pendencias vacinais" value={pendingVaccines.length} tone="amber" />
        <Metric label="Bloqueios de adocao" value={blockedAdoptions.length} tone="red" />
        <Metric label="Alertas de estoque" value={unsafeStock.length} tone="blue" />
        <Metric label="Auditorias" value={auditLogs.length} tone="green" />
      </div>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Central de relatorios</h2>
          <span>Exportacoes gerenciais</span>
        </div>
        <div className="report-grid">
          <ReportCard
            title="Custos mensais"
            meta={formatCurrency(dashboard.totalCost)}
            description="Consolida alimentacao, medicamentos, exames e procedimentos."
            action="Exportar custos"
            onAction={exportCostCsv}
          />
          <ReportCard
            title="Estoque critico"
            meta={`${unsafeStock.length} alertas`}
            description="Lista lotes vencidos, zerados e abaixo do minimo."
            action="Exportar estoque"
            onAction={exportStockCsv}
          />
          <ReportCard
            title="Aptidao para adocao"
            meta={`${blockedAdoptions.length} bloqueios`}
            description="Mostra quais animais ainda possuem pendencias clinicas."
            action="Exportar bloqueios"
            onAction={exportAdoptionCsv}
          />
          <ReportCard
            title="Impressao"
            meta="PDF pelo navegador"
            description="Gera uma versao imprimivel do painel atual."
            action="Imprimir tela"
            onAction={() => window.print()}
          />
        </div>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Vacinas pendentes</h2>
          <span>Animais que bloqueiam alta/adocao</span>
        </div>
        <DataTable columns={['Animal', 'Vacina', 'Prazo', 'Status']}>
          {pendingVaccines.map((vaccine) => {
            const animal = animals.find((item) => item.id === vaccine.animalId)
            return (
              <tr key={vaccine.id}>
                <td>{animal?.name}</td>
                <td>{vaccine.vaccine}</td>
                <td>{formatDate(vaccine.dueDate)}</td>
                <td><Badge tone="warning">{vaccine.status}</Badge></td>
              </tr>
            )
          })}
        </DataTable>
      </section>
    </section>
  )
}

function AuditView({ auditLogs }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Logs de auditoria</h2>
        <span>Acoes relevantes do sistema</span>
      </div>
      <DataTable columns={['Data', 'Usuario', 'Perfil', 'Acao']}>
        {auditLogs.map((log) => (
          <tr key={log.id}>
            <td>{log.at}</td>
            <td>{log.user}</td>
            <td>{log.role}</td>
            <td>{log.action}</td>
          </tr>
        ))}
      </DataTable>
    </section>
  )
}

function MvcView({ animalCount, auditCount, medicationCount, syncMode, treatmentCount }) {
  const models = [
    ['Animal', `${animalCount} registros`, 'peso, especie, idade, leito e status critico'],
    ['Medicamento', `${medicationCount} itens`, 'lote, validade, estoque e custo por unidade'],
    ['Tratamento', `${treatmentCount} planos`, 'situacao clinica aberta ou concluida'],
    ['Auditoria', `${auditCount} eventos`, 'historico de alteracoes e operacoes sensiveis'],
  ]

  const controllers = [
    'AuthController simula login e permissoes por perfil.',
    'AtendimentoController registra aplicacao e baixa estoque.',
    'EstoqueController bloqueia vacina zerada, vencida ou abaixo da regra.',
    'StatusController impede adocao com vacina pendente, tratamento aberto ou isolamento.',
    'RelatorioController exporta CSV e consolida indicadores gerenciais.',
  ]

  return (
    <section className="page-grid">
      <section className="panel wide">
        <div className="panel-heading">
          <h2>Arquitetura MVC aplicada</h2>
          <span>React + API local em Node + persistencia JSON</span>
        </div>
        <div className="schema-grid">
          {models.map(([name, meta, description]) => (
            <div className="schema-item" key={name}>
              <strong>{name}</strong>
              <span>{meta}</span>
              <p>{description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Persistencia</h2>
          <span>Status atual</span>
        </div>
        <div className="dose-box">
          <span>Camada de dados</span>
          <strong>{syncMode}</strong>
        </div>
        <p className="muted">
          A API local salva no arquivo server/data/petmanager.json. Se ela estiver offline,
          o sistema usa LocalStorage como fallback.
        </p>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Controllers</h2>
          <span>Fluxos e validacoes</span>
        </div>
        <div className="stack-list">
          {controllers.map((controller) => (
            <div className="list-item plain" key={controller}>
              <span>{controller}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel wide">
        <div className="panel-heading">
          <h2>Maquina de estados</h2>
          <span>Transicoes permitidas</span>
        </div>
        <div className="state-flow">
          {Object.entries(statusTransitions).map(([from, next]) => (
            <div key={from}>
              <strong>{from}</strong>
              <span>{next.join(' -> ')}</span>
            </div>
          ))}
        </div>
      </section>
    </section>
  )
}

function ReportCard({ action, description, meta, onAction, title }) {
  return (
    <div className="report-card">
      <span>{meta}</span>
      <strong>{title}</strong>
      <p>{description}</p>
      <button type="button" className="secondary-button" onClick={onAction}>
        {action}
      </button>
    </div>
  )
}

function Metric({ label, value, tone }) {
  return (
    <div className={`metric ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function DataTable({ columns, children }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

function Badge({ children, tone = 'neutral' }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

function getBlankAnimal() {
  return {
    id: '',
    name: '',
    species: 'Canino',
    breed: 'SRD',
    sex: 'Femea',
    age: '',
    weight: '',
    criticality: 'Baixo',
    entryDate: TODAY,
    bed: 'Sem leito',
    foodCost: 0,
    notes: '',
  }
}

function getBlankMedication() {
  return {
    id: '',
    name: '',
    type: 'Antibiotico',
    active: '',
    doseMgKg: '',
    concentrationMgMl: '',
    unit: 'ml',
    stock: 0,
    minStock: 0,
    lot: '',
    expiresAt: '2026-12-31',
    costPerUnit: 0,
  }
}

function statusTone(status) {
  if (status === 'Disponivel para adocao' || status === 'Alta clinica') return 'success'
  if (status === 'Em isolamento') return 'danger'
  if (status === 'Triagem') return 'warning'
  return 'info'
}

function stockTone(status) {
  if (status === 'Vencido' || status === 'Zerado') return 'danger'
  if (status === 'Baixo') return 'warning'
  return 'success'
}

export default App
